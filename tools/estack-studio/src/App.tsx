import { topBar } from "./lib/selection.ts";
import { BookOpen, FileDiff, GitFork, MessageSquare, Moon, Route, Sun } from "lucide-react";
import { Branch, Menu } from "./pages/Menu.tsx";
import { AtlasSearch } from "./pages/Atlas.tsx";
import { Logo } from "./pages/Artwork.tsx";
import { ReadingProgress } from "./pages/Navigation.tsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Changes } from "./components/Changes.tsx";
import { Flow } from "./components/Flow.tsx";
import { Outline } from "./components/Outline.tsx";
import { PromptDialog } from "./components/PromptDialog.tsx";
import { DocSelect, Picker, Reader } from "./components/Reader.tsx";
import { SidePanel, type Draft } from "./components/SidePanel.tsx";
import { StudioContext, type ResolvedAnnotation, type Studio } from "./context.ts";
import { extractHandoffs } from "./lib/handoffs.ts";
import { locate, parseBlocks, unitsOf } from "./lib/markdown.ts";
import { focusAtEnd, keepInPanel, onScreen, revealInPanel } from "./lib/dom.ts";
import { remapToSource } from "./lib/generated.ts";
import { buildPrompt, draftNote, resolveNote } from "./lib/prompt.ts";
import { isStatic, useAnnotations, useSnapshot } from "./lib/store.ts";
import type { Annotation, Handoff } from "./types.ts";

type View = "read" | "outline" | "flow" | "changes";
const VIEWS: { id: View; label: string }[] = [
  { id: "read", label: "Skills" },
  { id: "outline", label: "Call outline" },
  { id: "flow", label: "Scenarios" },
  { id: "changes", label: "Changes" },
];

interface NavState {
  view: View;
  doc: string;
  /** The line a jump landed on; it goes into the address, so a copied link opens at the same passage. */
  line?: number;
  /** How many studio jumps lie behind this entry; the back button shows when there is one. */
  depth: number;
  y?: number;
}

/** A place as an address: #/read/<doc>[/L<line>] for a file, #/<view> for the other views. */
function hashOf(s: { view: View; doc: string; line?: number }): string {
  if (s.view !== "read") return `#/${s.view}`;
  // Station keys hold a colon, which an address fragment may keep as it is.
  return `#/read/${encodeURIComponent(s.doc).replace(/%3A/gi, ":")}${s.line ? `/L${s.line}` : ""}`;
}

function parseHash(hash: string): { view: View; doc?: string; line?: number } | null {
  const m = hash.match(/^#\/(read|outline|flow|changes)(?:\/([^/]+)(?:\/L(\d+))?)?\/?$/);
  if (!m) return null;
  try {
    return { view: m[1] as View, doc: m[2] ? decodeURIComponent(m[2]) : undefined, line: m[3] ? Number(m[3]) : undefined };
  } catch {
    return null;
  }
}

/** The place the page was opened at, when its address names one: a shared link wins over the last place visited. */
const linked = typeof location === "undefined" ? null : parseHash(location.hash);

function stored<T extends string>(key: string, fallback: T): T {
  try {
    return (localStorage.getItem(key) as T) || fallback;
  } catch {
    return fallback;
  }
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

const newId = () => Math.random().toString(36).slice(2, 10);

/** After back or forward: the control you left from if it is on screen, else the first passage or control in view. */
/** Where focus was, by element and by passage identity: switching files replaces the elements. */
type Origin = { el: Element | null; doc?: string; start?: string; nth?: number };
const originOf = (el: Element | null): Origin => {
  const u = el instanceof HTMLElement && el.dataset.doc && el.dataset.start ? el : null;
  if (!u) return { el };
  const same = [...document.querySelectorAll(`#content [data-doc="${u.dataset.doc}"][data-start="${u.dataset.start}"]`)];
  return { el, doc: u.dataset.doc, start: u.dataset.start, nth: Math.max(0, same.indexOf(u)) };
};

function restoreFocus(from: Origin | null) {
  let origin = from?.el ?? null;
  if (from && !origin?.isConnected && from.doc) {
    const same = document.querySelectorAll(`#content [data-doc="${from.doc}"][data-start="${from.start}"]`);
    origin = same[from.nth ?? 0] ?? same[0] ?? null;
  }
  const inView = onScreen;
  const content = document.getElementById("content");
  if (origin instanceof HTMLElement && origin.isConnected && content?.contains(origin) && inView(origin)) {
    origin.focus({ preventScroll: true });
    return;
  }
  const first = [...(content?.querySelectorAll<HTMLElement>("[data-start], button, a[href], summary") ?? [])].find(
    (el) => !el.closest("[hidden]") && inView(el),
  );
  (first ?? content)?.focus({ preventScroll: true });
}

type Theme = "light" | "dark";
const asTheme = (v: string | null): Theme | null => (v === "light" || v === "dark" ? v : null);
const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

/** Follow the system theme until the reader chooses one. */
function ThemeSwitch() {
  const [choice, setChoice] = useState<Theme | null>(() => asTheme(stored("fs-theme", "")));
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches);
  const theme: Theme = choice ?? (systemDark ? "dark" : "light");
  useEffect(() => {
    if (choice) {
      document.documentElement.dataset.theme = choice;
      store("fs-theme", choice);
    } else delete document.documentElement.dataset.theme;
  }, [choice]);
  useEffect(() => {
    const q = darkQuery();
    const onSystem = () => setSystemDark(q.matches);
    // Another open tab flipped it: follow.
    const onStorage = (e: StorageEvent) => e.key === "fs-theme" && setChoice(asTheme(e.newValue));
    q.addEventListener("change", onSystem);
    window.addEventListener("storage", onStorage);
    return () => {
      q.removeEventListener("change", onSystem);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const next = theme === "dark" ? "Switch to light" : "Switch to dark";
  return (
    <button className="theme" aria-label={next} title={next} onClick={() => setChoice(theme === "dark" ? "light" : "dark")}>
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}
const hhmm = (d: Date) => d.toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit" });
const short = (files: string[]) => files.map((f) => f.split("/").slice(-2).join("/")).join(", ");

export function App() {
  const [view, setViewState] = useState<View>(() => linked?.view ?? stored<View>("fs-view", "read"));
  const [docKey, setDocKey] = useState<string>(() => linked?.doc ?? stored("fs-doc", "ship"));
  const [depth, setDepth] = useState(0);
  const [baseInput, setBaseInput] = useState("main");
  const [baseRef, setBaseRef] = useState("main");
  const { snap, updatedAt, lastFiles, error, loading, connected, retry } = useSnapshot(baseRef);
  const notes = useAnnotations();
  // Another tab's notes were merged into this one's: say so once.
  useEffect(() => {
    if (notes.merged) setNotice(notes.merged.text);
  }, [notes.merged]); // eslint-disable-line react-hooks/exhaustive-deps
  const [focus, setFocus] = useState<{ doc: string; line?: number; nonce: number } | null>(() =>
    linked?.view === "read" && linked.doc && linked.line ? { doc: linked.doc, line: linked.line, nonce: Date.now() } : null,
  );
  const [pending, setPending] = useState<Draft | null>(null);
  const [tab, setTab] = useState<"notes" | "issues">("notes");
  const [issueHi, setIssueHi] = useState<{ id: number; nonce: number } | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [pulse, setPulse] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheetOpen, setSheetOpenState] = useState(false);
  // Keep the selected or focused passage in place as a panel changes the column width.
  const preserveReadingPosition = (passage?: HTMLElement | null) => {
    if (view !== "read" || window.scrollY === 0) return;
    const anchor =
      passage && onScreen(passage) ? passage : [...document.querySelectorAll<HTMLElement>(".doc-body [data-top]")].find(onScreen);
    if (!anchor) return;
    const offset = anchor.getBoundingClientRect().top;
    requestAnimationFrame(() => {
      if (anchor.isConnected && anchor.offsetParent) window.scrollBy(0, anchor.getBoundingClientRect().top - offset);
    });
  };
  const setSheetOpen = (open: boolean, passage?: HTMLElement | null) => {
    if (open !== sheetOpen && matchMedia("(min-width:1001px)").matches) {
      preserveReadingPosition(passage ?? document.querySelector(".doc-body [data-drafting], .doc-body .unit:focus"));
    }
    setSheetOpenState(open);
  };
  const viewScroll = useRef<Partial<Record<View, number>>>({});
  /** The passage the open draft is about; focus goes back to it when the draft closes. */
  const draftFrom = useRef<{ el: HTMLElement; doc?: string; start?: string } | null>(null);
  // The passage whose notes were opened last, and how many times in a row.
  const lastOpened = useRef<{ key: string; turn: number } | null>(null);
  const [draftAt, setDraftAt] = useState<{ doc: string; start: number } | null>(null);
  useEffect(() => {
    if (!pending) setDraftAt(null);
  }, [pending]);
  const nav = useRef({ view, doc: docKey });
  nav.current = { view, doc: docKey };

  useEffect(() => {
    if (!updatedAt) return;
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 1800);
    return () => clearTimeout(t);
  }, [updatedAt]);

  // A notice stays while you are on it (pointer or focus in the panel's status row), like the undo links.
  useEffect(() => {
    if (!notice) return;
    let t: ReturnType<typeof setTimeout>;
    let waited = false;
    const tick = () => {
      const status = document.querySelector(".panel-status");
      // …and while the sheet is collapsed, then a full turn once it opens, so a narrow screen gets to read it.
      const hidden = matchMedia("(max-width: 1000px)").matches && !!document.querySelector(".panel:not(.open)");
      if (hidden) waited = true;
      if (hidden || (status && (status.contains(document.activeElement) || status.matches(":hover")))) t = setTimeout(tick, 1000);
      else if (waited) {
        waited = false;
        t = setTimeout(tick, 8000);
      } else setNotice(null);
    };
    t = setTimeout(tick, 8000);
    return () => clearTimeout(t);
  }, [notice]);

  // The top bar wraps on narrow screens; everything that clears it (sticky rails, scroll padding) reads --top.
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    // A bar that scrolls away (phones) leaves nothing to clear.
    const ro = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--top", `${getComputedStyle(el).position === "sticky" ? el.offsetHeight : 0}px`),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [snap === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // A snapshot with nothing to compare (the published main site compares main with itself) has no Changes view.
  const showChanges = !isStatic || (!!snap?.baseOk && snap.docs.some((d) => d.base !== d.text));
  useEffect(() => {
    if (!snap || showChanges || view !== "changes") return;
    // A link or a remembered visit to Changes opens the source instead.
    setViewState("read");
    store("fs-view", "read");
    const s = { ...((history.state as NavState | null) ?? { ...nav.current, depth: 0 }), view: "read" as View };
    history.replaceState(s, "", hashOf(s));
  }, [snap, showChanges, view]);

  // Each history entry gets a name of its own (the browser's back menu, window switchers).
  const docTitle = snap?.docs.find((d) => d.key === docKey)?.title;
  useEffect(() => {
    const label = VIEWS.find((v) => v.id === view)?.label;
    document.title = view === "read" && docTitle ? `${docTitle} · ${label} · estack Studio` : `${label} · estack Studio`;
  }, [view, docTitle]);

  // Keep the current history entry's scroll position up to date, so Forward lands where you left, not at the top.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const s = history.state as NavState | null;
        if (s?.view) history.replaceState({ ...s, y: window.scrollY }, "");
      }, 200);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // A typed draft that is not saved yet is the one thing a reload would lose.
  const unsavedDraft = !!pending?.text.trim();
  useEffect(() => {
    if (!unsavedDraft) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsavedDraft]);

  /** The control each history entry was left from, so back and forward put the keyboard where it was. */
  const origins = useRef(new Map<number, Origin>());
  /** The history depth on screen now. */
  const depthNow = useRef(0);

  // Browser back and forward move between the places the studio jumped to.
  useEffect(() => {
    history.scrollRestoration = "manual";
    const first: NavState = { view: nav.current.view, doc: nav.current.doc, line: linked?.line, depth: 0 };
    history.replaceState(first, "", hashOf(first));
    const onPop = (e: PopStateEvent) => {
      const s = e.state as NavState | null;
      if (!s?.view) {
        // An address typed or pasted into this tab: go there as a jump, so Back returns.
        const to = parseHash(location.hash);
        if (!to) return;
        const d = depthNow.current + 1;
        const next: NavState = { view: to.view, doc: to.doc ?? nav.current.doc, line: to.line, depth: d };
        history.replaceState(next, "", hashOf(next));
        depthNow.current = d;
        setDepth(d);
        setViewState(next.view);
        setDocKey(next.doc);
        setFocus(next.view === "read" ? { doc: next.doc, line: next.line, nonce: Date.now() } : null);
        store("fs-view", next.view);
        store("fs-doc", next.doc);
        return;
      }
      // Leaving this entry by back or forward: remember where focus was, for coming back to it.
      origins.current.set(depthNow.current, originOf(document.activeElement));
      depthNow.current = s.depth;
      setViewState(s.view);
      setDocKey(s.doc);
      setDepth(s.depth);
      // Restoring a place is not a jump: the old jump target must not pull the page elsewhere.
      setFocus(null);
      store("fs-view", s.view);
      store("fs-doc", s.doc);
      requestAnimationFrame(() => {
        window.scrollTo({ top: s.y ?? 0 });
        requestAnimationFrame(() => restoreFocus(origins.current.get(s.depth) ?? null));
      });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const push = useCallback((next: { view: View; doc: string; line?: number }) => {
    const cur = (history.state as NavState | null) ?? { ...nav.current, depth: 0 };
    history.replaceState({ ...cur, y: window.scrollY }, "");
    origins.current.set(cur.depth ?? 0, originOf(document.activeElement));
    const d = (cur.depth ?? 0) + 1;
    depthNow.current = d;
    history.pushState({ ...next, depth: d } satisfies NavState, "", hashOf(next));
    setDepth(d);
    store("fs-view", next.view);
    store("fs-doc", next.doc);
  }, []);

  /** Switch tabs; each view keeps its own scroll position. */
  const setView = useCallback(
    (v: View) => {
      if (v === nav.current.view) return;
      viewScroll.current[nav.current.view] = window.scrollY;
      push({ view: v, doc: nav.current.doc });
      setViewState(v);
      requestAnimationFrame(() => window.scrollTo({ top: viewScroll.current[v] ?? 0 }));
    },
    [push],
  );

  const openDoc = useCallback(
    (doc: string, line?: number) => {
      viewScroll.current[nav.current.view] = window.scrollY;
      push({ view: "read", doc, line });
      setViewState("read");
      setDocKey(doc);
      setFocus({ doc, line, nonce: Date.now() });
    },
    [push],
  );

  const studio = useMemo<Studio | null>(() => {
    if (!snap) return null;
    const docs = new Map(snap.docs.map((d) => [d.key, d]));
    const handoffs = extractHandoffs(snap.docs, "text");
    const baseHandoffs = extractHandoffs(snap.docs, "base");
    const incoming = new Map<string, Handoff[]>();
    for (const list of handoffs.values()) for (const h of list) incoming.set(h.target, [...(incoming.get(h.target) ?? []), h]);
    const resolved = new Map<string, ResolvedAnnotation[]>();
    for (const ann of notes.items) {
      if (ann.doc === "") continue;
      resolved.set(ann.doc, [...(resolved.get(ann.doc) ?? []), { ann, unit: resolveNote(ann, docs) }]);
    }
    const lineOf = (doc: string, quote: string) => {
      const d = docs.get(doc);
      return d ? locate(unitsOf(parseBlocks(d.text)), quote)?.start : undefined;
    };
    return { snap, docs, handoffs, baseHandoffs, incoming, annotations: resolved, openDoc, lineOf, drafting: draftAt };
  }, [snap, notes.items, openDoc, draftAt]);

  /** Open `next` in the composer. A typed draft already there is saved as a note first, never dropped. */
  const replaceDraft = (next: Draft, el: HTMLElement | null, notices: string[] = []) => {
    if (pending?.text.trim() && pending !== next) {
      const draft = pending;
      notes.update((list) => [...list, toNote(draft)]);
      notices.push("Your unsaved draft was saved as a note.");
    }
    setNotice(notices.length ? notices.join(" ") : null);
    draftFrom.current = el ? { el, doc: el.dataset.doc, start: el.dataset.start } : null;
    // The passage being commented on stays marked while the draft is open, also after it re-renders.
    setDraftAt(el?.dataset.doc && el.dataset.start ? { doc: el.dataset.doc, start: Number(el.dataset.start) } : null);
    setPending({ ...next, id: newId() });
    setTab("notes");
    setSheetOpen(true, el);
  };

  const onQuote = (q: { doc: string; quote: string; line: number; endLine: number }, el?: HTMLElement) => {
    if (!studio) return;
    let next: Draft = { ...q, id: "", text: "" };
    const d = studio.docs.get(q.doc);
    // A generated station skill is overwritten by sync-stations.py; anchor the note to the station it came from.
    const source = d?.generated ? studio.docs.get(`station:${d.title}`) : undefined;
    const notices: string[] = [];
    if (d && source) {
      const r = remapToSource(d.text, source.text, q);
      if (r.kind === "mixed") {
        setNotice(
          `The selection mixes text the generator adds with text from ${source.path}; they are changed in different files, so comment on them separately.`,
        );
        setTab("notes");
        setSheetOpen(true);
        return;
      }
      if (r.kind === "generator-only") {
        notices.push(
          `This passage exists only in the generated ${d.path}; scripts/sync-stations.py adds it, so change the generator to change it.`,
        );
      } else {
        next = { ...next, doc: source.key, quote: r.quote, line: r.line, endLine: r.endLine };
        notices.push(
          r.kind === "exact"
            ? `This passage is in the generated ${d.path}; the note is attached to the source, ${source.path}.`
            : `This passage was rewritten during generation; the note is attached to the matching passage in the source, ${source.path}.`,
        );
      }
    }
    replaceDraft(next, el ?? null, notices);
    if (el) keepAboveSheet(el);
  };

  /** On a narrow screen the open sheet covers the lower half; keep the passage being discussed above it. */
  const keepAboveSheet = (el: HTMLElement) => {
    if (!matchMedia("(max-width: 1000px)").matches) return;
    requestAnimationFrame(() => {
      const sheet = document.querySelector(".panel")?.getBoundingClientRect().top ?? innerHeight;
      const bar = topBar();
      const r = el.getBoundingClientRect();
      if (r.bottom > sheet - 8 || r.top < bar) window.scrollBy({ top: r.top - bar - 12 });
    });
  };

  /** Show the first note on a passage: open the notes tab, bring the card into view, and focus its text. */
  const openNote = (doc: string, start: number, from?: HTMLElement) => {
    const ids = (studio?.annotations.get(doc) ?? []).filter((r) => r.unit?.start === start).map((r) => r.ann.id);
    if (!ids.length) return;
    // A passage with several notes: each press opens the next one, in the order the panel shows them.
    const key = `${doc}:${start}`;
    const turn = lastOpened.current?.key === key ? lastOpened.current.turn + 1 : 0;
    lastOpened.current = { key, turn };
    setTab("notes");
    setSheetOpen(true);
    // The passage it was opened from: use the currently visible copy if available.
    const passage =
      from ??
      document.querySelector<HTMLElement>(`.doc-body [data-note-doc="${doc}"][data-note-start="${start}"]`) ??
      document.querySelector<HTMLElement>(`.doc-body [data-doc="${doc}"][data-start="${start}"]:not([data-note-doc])`);
    if (passage?.offsetParent) keepAboveSheet(passage);
    requestAnimationFrame(() => {
      const cards = ids
        .map((id) => document.getElementById(`note-${id}`))
        .filter((c): c is HTMLElement => !!c)
        .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      const card = cards[turn % Math.max(cards.length, 1)];
      if (!card) return;
      revealInPanel(card);
      card.classList.remove("flash");
      void card.offsetWidth;
      card.classList.add("flash");
      setTimeout(() => card.classList.remove("flash"), 1700);
      const box = card.querySelector("textarea");
      if (!box) return;
      // On a short sheet the card's top may have to give way: the text box must not sit under the prompt row.
      keepInPanel(box);
      focusAtEnd(box);
    });
  };

  /** Put focus back on the passage a closed draft was about. */
  const returnFocus = () => {
    const from = draftFrom.current;
    draftFrom.current = null;
    const el = from?.el;
    // Only the same passage, still on screen: after switching files the element may show other text.
    // …and on screen: scrolled away, focusing it would pull the page back and J / K would start from there.
    if (from && el?.isConnected && el.offsetParent && el.dataset.doc === from.doc && el.dataset.start === from.start && onScreen(el)) {
      if (!el.hasAttribute("tabindex")) el.tabIndex = -1;
      el.focus({ preventScroll: true });
    } else {
      // The closed draft's text box takes focus with it; land on the notes tab instead of the page.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) document.querySelector<HTMLElement>(".panel [role=tab][aria-selected=true], .panel .notes-heading")?.focus();
      });
    }
  };

  if (!studio) {
    return <div className="boot">{error ? `Could not load: ${error}` : "Loading skills…"}</div>;
  }
  const doc = studio.docs.has(docKey) ? docKey : (studio.snap.docs[0]?.key ?? "");
  const changedCount = studio.snap.baseOk ? studio.snap.docs.filter((d) => d.base !== d.text).length : 0;
  const views = showChanges ? VIEWS : VIEWS.filter((v) => v.id !== "changes");
  const commit = studio.snap.commit?.slice(0, 7);
  const baseEdited = (baseInput.trim() || "main") !== baseRef;
  // The comparison asked for could not load: the page still shows the last one that did.
  const baseFailed = !!error && !loading && studio.snap.baseRef !== baseRef;
  const applyBase = () => (baseEdited ? setBaseRef(baseInput.trim() || "main") : baseFailed && retry());
  const baseBad = (!studio.snap.baseOk && !baseEdited && !loading) || (baseFailed && !baseEdited);

  let live: string;
  if (isStatic) live = "Static snapshot · " + new Date(studio.snap.generatedAt).toLocaleString("en-US", { hour12: false });
  else if (!connected) live = "Disconnected: skill edits will not show up";
  else if (error) live = "Could not load: showing what was last read";
  else if (updatedAt) live = `Live · ${short(lastFiles)} updated at ${hhmm(updatedAt)}`;
  else live = "Live";

  return (
    <StudioContext.Provider value={studio}>
      <div className="studio">
        <header className="top" ref={headerRef}>
          <a
            className="skip"
            href="#content"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById("content")?.focus();
            }}
          >
            Skip to content
          </a>
          <a
            className="skip"
            href="#tab-notes"
            onClick={(e) => {
              e.preventDefault();
              setSheetOpen(true);
              requestAnimationFrame(() => document.querySelector<HTMLElement>(".panel [role=tab][aria-selected=true], .panel .notes-heading")?.focus());
            }}
          >
            Skip to notes
          </a>
          <div className="brand">
            <Logo />
            estack <span>Studio</span>
          </div>
          <AtlasSearch />
          <Menu kind="repo" trigger={<Branch name={studio.snap.branch} />} label="Branch and comparison" alert={baseBad}>
            <span className="chip mono branch" title={`Current branch: ${studio.snap.branch}`}>
              {studio.snap.branch}
            </span>
            {isStatic &&
              commit &&
              (studio.snap.repoUrl ? (
                <a
                  className="chip mono"
                  href={`${studio.snap.repoUrl}/commit/${studio.snap.commit}`}
                  target="_blank"
                  rel="noreferrer"
                  title="The skills in this snapshot are read at this commit"
                >
                  {commit}
                </a>
              ) : (
                <span className="chip mono">{commit}</span>
              ))}
            {!isStatic ? (
              <form
                className="base"
                onSubmit={(e) => {
                  e.preventDefault();
                  applyBase();
                }}
              >
                <label htmlFor="base">Compare with</label>
                <input
                  id="base"
                  className={`mono ${baseBad ? "err" : ""}`}
                  value={baseInput}
                  aria-invalid={baseBad}
                  aria-describedby="base-state"
                  onChange={(e) => setBaseInput(e.target.value)}
                  onBlur={applyBase}
                />
                <span id="base-state" className={`base-state ${baseBad ? "bad" : ""}`} role="status">
                  {loading ? (
                    "Comparing…"
                  ) : baseEdited ? (
                    "Press Enter to apply"
                  ) : baseFailed ? (
                    <>
                      {`Could not compare with ${baseRef}; still showing ${studio.snap.baseRef}`} ·{" "}
                      <button type="button" className="link" onClick={retry}>
                        Retry
                      </button>
                    </>
                  ) : baseBad ? (
                    `${studio.snap.baseRef} not found; changes are not marked`
                  ) : (
                    ""
                  )}
                </span>
              </form>
            ) : (
              views.some((v) => v.id === "changes") && <span className="muted small">Compared with {studio.snap.baseRef}</span>
            )}
          </Menu>
          <nav className="views" aria-label="Views">
            {views.map((v) => (
              <button key={v.id} aria-pressed={view === v.id} onClick={() => setView(v.id)}>
                {{ read: <BookOpen />, outline: <GitFork />, flow: <Route />, changes: <FileDiff /> }[v.id]}
                {v.label}
                {v.id === "changes" && changedCount > 0 && <span className="count">{changedCount}</span>}
              </button>
            ))}
          </nav>
          {depth > 0 && (
            <button
              className="btn back"
              onClick={() => history.back()}
              title="Back to where you jumped from (the browser's Back works too)"
            >
              ← Back
            </button>
          )}
          <span className="sp" />
          <button className="btn notes-toggle" onClick={() => setSheetOpen(!sheetOpen)} aria-expanded={sheetOpen}>
            <MessageSquare size={16} />
            Notes {notes.items.length || ""}
            {pending?.text.trim() && " •"}
          </button>
          <span className={`live ${!connected || error ? "err" : ""} ${pulse ? "pulse" : ""}`} title={error ?? live} role="status">
            <i />
            <span>{live}</span>
          </span>

          <ThemeSwitch />
          <ReadingProgress />
        </header>
        <div className={`layout view-${view} ${sheetOpen ? "sheet-open" : ""}`}>
          {view === "read" && <Picker docKey={doc} onPick={(k) => openDoc(k)} />}
          <main className="content" id="content" tabIndex={-1}>
            <div hidden={view !== "read"}>
              <DocSelect docKey={doc} onPick={(k) => openDoc(k)} />
              <Reader docKey={doc} focus={focus} onQuote={onQuote} onOpenNote={openNote} />
            </div>
            <div hidden={view !== "outline"}>
              <Outline />
            </div>
            <div hidden={view !== "flow"}>
              <Flow
                onIssue={(id) => {
                  setTab("issues");
                  setIssueHi({ id, nonce: Date.now() });
                  setSheetOpen(true);
                }}
              />
            </div>
            <div hidden={view !== "changes"}>
              <Changes />
            </div>
          </main>
          <SidePanel
            onGeneralNote={() => replaceDraft({ doc: "", quote: "", line: 0, endLine: 0, text: "", id: "" }, null)}
            tab={tab}
            setTab={(t) => {
              setTab(t);
              setSheetOpen(true);
            }}
            pending={pending}
            setPending={setPending}
            notes={notes}
            notice={notice}
            highlightIssue={issueHi}
            synced={!!notice && notice === notes.merged?.text}
            sheetOpen={sheetOpen}
            setSheetOpen={setSheetOpen}
            onSaveDraft={(draft) => {
              const note = toNote(draft);
              notes.update((list) => [...list, note]);
              setPending(null);
              returnFocus();
              // The saved note takes the composer's place; bring it fully into the panel's view.
              requestAnimationFrame(() => {
                const card = document.getElementById(`note-${note.id}`);
                if (!card) return;
                revealInPanel(card);
                const box = card.querySelector("textarea");
                if (box) keepInPanel(box);
              });
            }}
            onDraftClosed={returnFocus}
            onRestoreDraft={(d) =>
              replaceDraft(d, document.querySelector<HTMLElement>(`.doc-body [data-doc="${d.doc}"][data-start="${d.line}"]`))
            }
            onPrompt={() => {
              // A typed draft is part of what you meant to send: save it and include it.
              let annotations = notes.items;
              if (pending?.text.trim()) {
                const note = toNote(pending);
                if (pending.doc === "" || resolveNote(draftNote(pending), studio.docs)) {
                  annotations = [...annotations, note];
                  notes.update((list) => [...list, note]);
                  setPending(null);
                  setNotice("The draft was saved as a note and added to the prompt.");
                } else {
                  setNotice("The draft no longer matches the source (it changed), so it is not in the prompt; the draft is still above.");
                }
              }
              const { commit: sha, repoUrl } = studio.snap;
              const source = isStatic && sha ? { commit: sha, repoUrl } : undefined;
              setPrompt(buildPrompt({ annotations, docs: studio.docs, handoffs: studio.handoffs, evals: studio.snap.evals, source }));
            }}
          />
        </div>
        {prompt !== null && <PromptDialog prompt={prompt} onClose={() => setPrompt(null)} />}
      </div>
    </StudioContext.Provider>
  );
}

function toNote(d: Draft): Annotation {
  return {
    id: newId(),
    doc: d.doc,
    quote: d.quote,
    line: d.line,
    endLine: d.endLine,
    comment: d.text.trim(),
    createdAt: new Date().toISOString(),
  };
}
