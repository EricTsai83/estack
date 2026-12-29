import { CircleDot, MessageSquare, Plus, SquareTerminal } from "lucide-react";
import { Stationery } from "../pages/Artwork.tsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStudio } from "../context.ts";
import { focusAtEnd, keepInPanel, onScreen, revealInPanel } from "../lib/dom.ts";
import { locate, parseBlocks, unitsOf } from "../lib/markdown.ts";
import { draftNote, readingOrder, resolveNote } from "../lib/prompt.ts";
import { isStatic, type SaveState } from "../lib/store.ts";
import { pick, plural } from "../lib/i18n.ts";
import type { Annotation, Issue } from "../types.ts";

/** A comment being written: the passage it is about and the text so far. */
export interface Draft {
  /** New for every opened draft, so opening the same passage again still brings the composer up. */
  id: string;
  doc: string;
  quote: string;
  line: number;
  endLine: number;
  text: string;
}

interface Notes {
  items: Annotation[];
  update: (fn: (a: Annotation[]) => Annotation[]) => void;
  state: SaveState;
  retry: () => void;
}

interface Props {
  onGeneralNote: () => void;
  tab: "notes" | "issues";
  setTab: (t: "notes" | "issues") => void;
  pending: Draft | null;
  setPending: (p: Draft | null) => void;
  notes: Notes;
  notice: string | null;
  onSaveDraft: (d: Draft) => void;
  /** The draft closed without saving; the app returns focus to its passage. */
  onDraftClosed: () => void;
  /** Bring back a discarded draft; the app saves any draft typed since then first. */
  onRestoreDraft: (d: Draft) => void;
  onPrompt: () => void;
  highlightIssue: { id: number; nonce: number } | null;
  /** The current notice says another tab's notes were loaded or merged. */
  synced: boolean;
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
}

const newId = () => Math.random().toString(36).slice(2, 10);

/** How a file is named in note labels: stations by folder, skills by name. */
export const docLabel = (doc: { kind: string; title: string } | undefined, fallback: string) =>
  doc ? (doc.kind === "skill" ? doc.title : `${doc.kind}s/${doc.title}`) : fallback;

/** The draft that last brought the composer into view; coming back to the tab does not do it again. */
let shownDraft = "";

function saveText(state: SaveState): string {
  if (state === "loading") return "Loading notes…";
  if (state === "saving") return "Saving…";
  if (state === "saved") return "Saved";
  if (state === "error") return "Could not save; your notes are still on this page";
  if (state === "load-error") return "Could not read saved notes; new notes are not written to the file until they load";
  return "";
}

/** Notes removed together, each with the place it had in the list, so Undo puts it back there. */
type Removed = { a: Annotation; at: number }[];

function useNarrow() {
  const query = "(max-width: 1000px)";
  const [narrow, setNarrow] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

export function SidePanel({
  onGeneralNote,
  tab,
  setTab,
  pending,
  setPending,
  notes,
  notice,
  onSaveDraft,
  onDraftClosed,
  onRestoreDraft,
  onPrompt,
  highlightIssue,
  synced,
  sheetOpen,
  setSheetOpen,
}: Props) {
  const studio = useStudio();
  const { issues } = studio.snap;
  /** Every delete still undoable, oldest first; Undo and ⌘/Ctrl+Z take back the newest. */
  const [removed, setRemoved] = useState<Removed[]>([]);
  const removedCount = removed.reduce((n, b) => n + b.length, 0);
  const [discarded, setDiscarded] = useState<Draft | null>(null);
  /** Which undo came last, so ⌘/Ctrl+Z takes back the most recent action first. */
  const lastUndo = useRef<"notes" | "draft">("notes");
  /** Retry disappears once the save works; focus then lands on the current tab instead of the page. */
  const retried = useRef(false);
  const panelRef = useRef<HTMLElement>(null);
  /** Each tab keeps its own scroll position, so switching back lands where you were. */
  // Recorded as you scroll, so every way of switching tabs (a click, a new draft, a jump) keeps it.
  const tabScroll = useRef<Record<string, number>>({});
  const shownTab = useRef(tab);
  useLayoutEffect(() => {
    shownTab.current = tab;
    if (panelRef.current) panelRef.current.scrollTop = tabScroll.current[tab] ?? 0;
  }, [tab]);
  const showTab = (t: "notes" | "issues", focus = false) => {
    setTab(t);
    if (focus) document.getElementById(`tab-${t}`)?.focus();
  };
  // Arrow keys, Home and End move between the two tabs, as in any tab list.
  const onTabKey = (e: { key: string; preventDefault: () => void }) => {
    const order = ["notes", "issues"] as const;
    const at = order.indexOf(tab);
    const to = { ArrowRight: order[(at + 1) % 2], ArrowLeft: order[(at + 1) % 2], Home: order[0], End: order[1] }[e.key];
    if (!to) return;
    e.preventDefault();
    showTab(to, true);
  };
  const toggleRef = useRef<HTMLButtonElement>(null);
  const narrow = useNarrow();
  const collapsed = narrow && !sheetOpen;
  // What the collapsed sheet would hide but you need to see: a failed save, or something you can still undo.
  const failed = notes.state === "error" || notes.state === "load-error";
  const loud = failed;
  const quiet = notes.state === "saving" || notes.state === "saved" || notes.state === "loading";
  const attention = failed
    ? { text: "Save failed", bad: true }
    : removed.length || discarded
      ? { text: "Undo available", bad: false }
      : synced
        ? { text: "Synced", bad: false }
        : null;
  const { items, update } = notes;
  const resolvedLine = (a: Annotation) => (studio.annotations.get(a.doc) ?? []).find((r) => r.ann.id === a.id)?.unit?.start;
  const stale = items.filter((a) => a.doc !== "" && !resolvedLine(a));
  // The same rule the prompt uses: something to say, about text that is still there (or the whole design).
  const ready = items.filter((a) => a.comment.trim() && (a.doc === "" || resolvedLine(a))).length;
  const empty = items.filter((a) => !a.comment.trim()).length;
  /** A typed draft is saved and included when the prompt is built, if its text is still in the file. */
  const draftStale = !!pending && pending.doc !== "" && !resolveNote(draftNote(pending), studio.docs);
  const draftReady = !!pending?.text.trim() && !draftStale;
  const draftUnsaved = !!pending?.text.trim();

  // Undo links stay while you are on them: when the time is up, focus or the pointer in the status area
  // keeps them a little longer, so the link never vanishes from under the keyboard.
  const expire = (ms: number, done: () => void) => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const status = panelRef.current?.querySelector(".panel-status");
      if (status && (status.contains(document.activeElement) || status.matches(":hover"))) t = setTimeout(tick, 1000);
      else done();
    };
    t = setTimeout(tick, ms);
    return () => clearTimeout(t);
  };
  useEffect(() => (removed.length ? expire(8000, () => setRemoved([])) : undefined), [removed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (discarded ? expire(10000, () => setDiscarded(null)) : undefined), [discarded]); // eslint-disable-line react-hooks/exhaustive-deps

  // The panel's sticky head and foot must not cover a focused control: scrolling clears them by their real height.
  // On a narrow screen the sheet's own height is what the page must clear.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const measure = () => {
      const head = panel.querySelector<HTMLElement>(".panel-head")?.offsetHeight ?? 0;
      const foot = panel.querySelector<HTMLElement>(".panel-foot")?.offsetHeight ?? 0;
      panel.style.scrollPaddingTop = `${head + 8}px`;
      panel.style.scrollPaddingBottom = `${foot + 8}px`;
      document.documentElement.style.setProperty("--sheet-h", `${panel.offsetHeight}px`);
      // When the pinned head and foot leave too little room for a text box, the foot scrolls with the notes.
      // (A data attribute: React owns the class list.)
      panel.toggleAttribute("data-tight", panel.clientHeight - head - foot < 140);
      // A head that grows or pins (a failing save) must not cover the text box being typed in.
      const active = document.activeElement;
      if (active instanceof HTMLTextAreaElement && panel.contains(active)) keepInPanel(active);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(panel);
    for (const el of panel.querySelectorAll(".panel-head, .panel-foot")) ro.observe(el);
    return () => ro.disconnect();
  }, [tab, sheetOpen, failed]);

  // ⌘/Ctrl+Z outside a text field brings back what was just deleted or discarded (text fields keep their own undo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== "z") return;
      if (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]")) return;
      // An open dialog owns the keyboard; the page behind it does not change.
      if (document.querySelector("dialog[open]")) return;
      const status = panelRef.current?.querySelector(".panel-status");
      const undo =
        status?.querySelector<HTMLElement>(`[data-undo="${lastUndo.current}"]`) ?? status?.querySelector<HTMLElement>("[data-undo]");
      if (!undo) return;
      e.preventDefault();
      undo.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (failed || !retried.current) return;
    retried.current = false;
    if (document.activeElement === document.body) document.getElementById(`tab-${tab}`)?.focus();
  }, [failed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Collapsing the sheet takes its contents out of the tab order; focus stays on the toggle.
  useEffect(() => {
    if (collapsed && panelRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
  }, [collapsed]);

  const remove = (list: Annotation[]) => {
    const ids = new Set(list.map((a) => a.id));
    const batch = items.flatMap((a, at) => (ids.has(a.id) ? [{ a, at }] : []));
    setRemoved((prev) => [...prev, batch]);
    lastUndo.current = "notes";
    update((all) => all.filter((a) => !ids.has(a.id)));
    // The deleted card took focus with it; land on Undo, the one thing you may want next.
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>("[data-undo='notes']")?.focus());
  };

  const restore = (back: Removed) =>
    update((all) => {
      const out = all.slice();
      for (const { a, at } of back) if (!out.some((x) => x.id === a.id)) out.splice(Math.min(at, out.length), 0, a);
      return out;
    });

  const cancel = () => {
    if (pending?.text.trim()) {
      setDiscarded(pending);
      lastUndo.current = "draft";
    }
    setPending(null);
    onDraftClosed();
  };

  return (
    <aside
      ref={panelRef}
      className={`panel ${sheetOpen ? "open" : ""} ${pending ? "composing" : ""} ${failed ? "failed" : ""}`}
      aria-label={issues ? "Notes and review issues" : "Notes"}
      onScroll={(e) => (tabScroll.current[shownTab.current] = e.currentTarget.scrollTop)}
    >
      <div className="panel-head">
        <div className="panel-tabs">
          {issues ? (
            <div className="tablist" role="tablist" aria-label="Notes and review issues" onKeyDown={onTabKey}>
              <button
                role="tab"
                id="tab-notes"
                aria-selected={tab === "notes"}
                aria-controls={tab === "notes" ? "panel-notes" : undefined}
                tabIndex={tab === "notes" ? 0 : -1}
                onClick={() => showTab("notes")}
              >
                <MessageSquare size={15} />
                Notes <span className="count">{items.length}</span>
                {draftUnsaved && (tab !== "notes" || collapsed) && <span className="draft-dot">Unsaved draft</span>}
              </button>
              <button
                role="tab"
                id="tab-issues"
                aria-selected={tab === "issues"}
                aria-controls={tab === "issues" ? "panel-issues" : undefined}
                tabIndex={tab === "issues" ? 0 : -1}
                onClick={() => showTab("issues")}
              >
                <CircleDot size={15} />
                Issues <span className="count">{issues.length}</span>
              </button>
            </div>
          ) : (
            <h2 className="notes-heading" id="tab-notes" tabIndex={-1}>
              <MessageSquare size={15} />
              Notes <span className="count">{items.length}</span>
              {draftUnsaved && collapsed && <span className="draft-dot">Unsaved draft</span>}
            </h2>
          )}
          <span className="sp" />
          {collapsed && attention && (
            <button
              className={`btn sheet-alert ${attention.bad ? "bad" : ""}`}
              onClick={() => {
                setSheetOpen(true);
                // The chip disappears with the opened sheet; focus the action it stood for (Retry or Undo).
                requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>(".panel-status button")?.focus());
              }}
            >
              {attention.text}
            </button>
          )}
          <button ref={toggleRef} className="sheet-toggle btn" aria-expanded={sheetOpen} onClick={() => setSheetOpen(!sheetOpen)}>
            {sheetOpen ? "Collapse" : "Expand"}
          </button>
        </div>
        {(loud || notice || removed.length > 0 || discarded) && (
          <div className="panel-status" role="status" inert={collapsed}>
            {loud && (
              <span className="bad">
                {saveText(notes.state)}
                {(notes.state === "error" || notes.state === "load-error") && (
                  <>
                    {" · "}
                    <button
                      className="link"
                      onClick={() => {
                        retried.current = true;
                        notes.retry();
                      }}
                    >
                      Retry
                    </button>
                  </>
                )}
              </span>
            )}
            {removed.length > 0 && (
              <span>
                {`Deleted ${plural(removedCount, "note", "notes")}`} ·{" "}
                <button
                  data-undo="notes"
                  className="link"
                  onClick={() => {
                    const back = removed[removed.length - 1];
                    restore(back);
                    setRemoved((r) => r.slice(0, -1));
                    // The note comes back in Notes, and focus follows it there.
                    showTab("notes");
                    requestAnimationFrame(() => {
                      const box = document.getElementById(`note-${back[0].a.id}`)?.querySelector("textarea");
                      if (box && !box.closest("[inert]")) {
                        keepInPanel(box);
                        focusAtEnd(box);
                      } else if (document.activeElement === document.body) toggleRef.current?.focus();
                    });
                  }}
                >
                  {removed.length > 1 ? `Undo the last ${removed[removed.length - 1].length}` : "Undo"}
                </button>
              </span>
            )}
            {discarded && (
              <span>
                Discarded a draft ·{" "}
                <button
                  data-undo="draft"
                  className="link"
                  onClick={() => {
                    onRestoreDraft(discarded);
                    setDiscarded(null);
                  }}
                >
                  Undo
                </button>
              </span>
            )}
            {notice && <span className="notice">{notice}</span>}
          </div>
        )}
      </div>
      {!issues || tab === "notes" ? (
        <div className="panel-body" id="panel-notes" role={issues ? "tabpanel" : "region"} aria-labelledby="tab-notes" inert={collapsed}>
          {pending && (
            <Composer draft={pending} onChange={setPending} onSave={() => onSaveDraft(pending)} onCancel={cancel} stale={draftStale} />
          )}
          {!items.length && !pending && (
            <div className="empty">
              <Stationery />
              <strong>No notes yet</strong>
              <p>Select text in the source and click Comment to leave a note.</p>
              <button className="btn" onClick={onGeneralNote}>
                <Plus size={15} />
                Add general note
              </button>
            </div>
          )}
          {!!items.length && !pending && (
            <button className="btn" onClick={onGeneralNote}>
              <Plus size={14} />
              Add general note
            </button>
          )}
          {/* Listed in the same order the prompt numbers them. */}
          {[...items].sort(readingOrder(studio.docs)).map((a) => (
            <NoteCard key={a.id} a={a} line={resolvedLine(a)} update={update} onRemove={() => remove([a])} />
          ))}
          <div className="panel-foot">
            <button className="btn primary" disabled={!ready && !draftReady} onClick={onPrompt}>
              <SquareTerminal size={16} />
              {`Generate prompt (${ready + (draftReady ? 1 : 0)}${draftReady ? ", with draft" : ""})`}
            </button>
            {/* Routine save progress sits here, in a slot of its own, so it never moves anything. Not announced:
                it changes at every pause in typing; failures are announced by the status row. */}
            <span className="save-mark muted">
              {quiet ? saveText(notes.state) : isStatic ? "Notes saved in this browser" : "Notes saved locally"}
            </span>
            {empty > 0 && <div className="muted small">{`${plural(empty, "note is", "notes are")} empty and left out of the prompt.`}</div>}
            {stale.length > 0 && (
              <div className="row small">
                <span className="muted">{`The source of ${plural(stale.length, "note", "notes")} changed; left out of the prompt.`}</span>
                <button className="link" onClick={() => remove(stale)}>
                  {`Clear ${stale.length === 1 ? "it" : `these ${stale.length}`}`}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="panel-body" id="panel-issues" role="tabpanel" aria-labelledby="tab-issues" inert={collapsed}>
          <p className="muted small">
            {"Issues collected during review, kept in "}
            <code>review/issues.json</code>
            {'. "Add as note" turns one into a note that goes into the prompt with yours.'}
          </p>
          {issues.map((i) => (
            <IssueCard
              key={i.id}
              issue={i}
              highlight={highlightIssue?.id === i.id ? highlightIssue.nonce : 0}
              items={items}
              update={update}
            />
          ))}
        </div>
      )}
    </aside>
  );
}

function Composer({
  draft,
  onChange,
  onSave,
  onCancel,
  stale,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  stale: boolean;
}) {
  const studio = useStudio();
  const ref = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const doc = studio.docs.get(draft.doc);
  const canSave = draft.text.trim().length > 0;
  // Each new draft brings the composer to the top of the panel and focuses it, with the text box clear of the
  // sticky head and foot even on a short sheet. Only the panel scrolls: the passage stays where you were reading.
  // Coming back to the tab later restores where you were instead.
  useEffect(() => {
    if (shownDraft === draft.id) return;
    shownDraft = draft.id;
    ref.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (box.current) revealInPanel(box.current);
      if (ref.current) keepInPanel(ref.current);
    });
  }, [draft.id]);
  return (
    <div className="composer" ref={box}>
      <div className="note-doc">
        {draft.doc ? `${docLabel(doc, draft.doc)}:${draft.line}` : "General note"}
        {draft.endLine > draft.line ? `–${draft.endLine}` : ""}
      </div>
      {draft.quote && <blockquote lang="en">{draft.quote}</blockquote>}
      {stale && (
        <div className="small bad">
          The source changed and this passage is gone; the draft stays out of the prompt. Copy your text and select again.
        </div>
      )}
      <textarea
        ref={ref}
        aria-label={!draft.doc ? "New general note" : `New note ${docLabel(doc, draft.doc)}:${draft.line}`}
        value={draft.text}
        placeholder="What should change, and why? (⌘/Ctrl + Enter to save)"
        onChange={(e) => onChange({ ...draft, text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canSave) onSave();
          // Esc only closes an empty draft; typed text is never lost to a stray key.
          if (e.key === "Escape" && !canSave) onCancel();
        }}
      />
      <div className="row">
        <button className="btn primary" disabled={!canSave} onClick={onSave}>
          Save note
        </button>
        <button className="btn" onClick={onCancel}>
          Discard
        </button>
      </div>
    </div>
  );
}

function NoteCard({
  a,
  line,
  update,
  onRemove,
}: {
  a: Annotation;
  line: number | undefined;
  update: Notes["update"];
  onRemove: () => void;
}) {
  const studio = useStudio();
  const doc = studio.docs.get(a.doc);
  const general = a.doc === "";
  const stale = !general && !line;
  return (
    <div className={`note ${stale ? "stale" : ""}`} id={`note-${a.id}`}>
      <div className="note-top">
        {general ? (
          <span className="b">General note</span>
        ) : (
          <button className="link mono" onClick={() => studio.openDoc(a.doc, line)}>
            {docLabel(doc, a.doc)}
            {line ? `:${line}` : ""}
          </button>
        )}
        {stale ? <span className="badge b-done">Source changed</span> : <span className="badge b-open">Open</span>}
        <span className="sp" />
        <button className="link danger" onClick={onRemove}>
          Delete
        </button>
      </div>
      {a.quote && <blockquote lang="en">{a.quote}</blockquote>}
      {!a.comment.trim() && <div className="small bad">Empty note; left out of the prompt</div>}
      <textarea
        aria-label={general ? "General note" : `Note ${docLabel(doc, a.doc)}${line ? `:${line}` : ""}`}
        onKeyDown={(e) => {
          // Esc goes back to the passage, when it is on screen; otherwise focus stays here.
          if (e.key !== "Escape" || !line) return;
          // Find the passage on screen, including a generated copy.
          const passage = [
            ...document.querySelectorAll<HTMLElement>(`.doc-body [data-note-doc="${a.doc}"][data-note-start="${line}"]`),
            ...document.querySelectorAll<HTMLElement>(`.doc-body [data-doc="${a.doc}"][data-start="${line}"]`),
          ].find(onScreen);
          passage?.focus({ preventScroll: true });
        }}
        value={a.comment}
        placeholder="Note"
        onChange={(e) => {
          const comment = e.target.value;
          update((list) => list.map((x) => (x.id === a.id ? { ...x, comment } : x)));
        }}
      />
    </div>
  );
}

const handledJumps = new Set<number>();

/** `highlight` is the nonce of the jump that asked for this issue (0 for none), so every jump scrolls again. */
function IssueCard({ issue, highlight, items, update }: { issue: Issue; highlight: number; items: Annotation[]; update: Notes["update"] }) {
  const studio = useStudio();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A jump is handled once; coming back to this tab later does not replay it.
    if (!highlight || !ref.current || handledJumps.has(highlight)) return;
    handledJumps.add(highlight);
    requestAnimationFrame(() => {
      if (!ref.current) return;
      revealInPanel(ref.current);
      // Focus comes along, so the next Tab reaches this issue's actions.
      ref.current.focus({ preventScroll: true });
    });
  }, [highlight]);
  const sev = { high: "High", mid: "Mid", low: "Low" }[issue.sev];
  const comment = `Review #${issue.id} "${pick(issue.title)}": ${pick(issue.body)}`;
  const add = (doc: string, quote: string, line?: number, endLine?: number) =>
    update((list) => [...list, { id: newId(), doc, quote, line, endLine, comment, issue: issue.id, createdAt: new Date().toISOString() }]);
  // Matched by issue number, so editing the added note's text does not offer the same issue again.
  const has = (doc: string, quote: string) =>
    items.some((a) => a.doc === doc && a.quote === quote && (a.issue === issue.id || (a.issue === undefined && a.comment === comment)));
  return (
    <div ref={ref} tabIndex={-1} className={`issue ${issue.sev} ${highlight ? "hl" : ""}`}>
      <div className="issue-h">
        <span className={`ipill ${issue.sev}`}>{sev}</span>
        <b>
          #{issue.id} {pick(issue.title)}
        </b>
      </div>
      {issue.status === "draft" && <span className="badge b-chg issue-badge">Draft fix in working tree</span>}
      <p>{pick(issue.body)}</p>
      {issue.anchors.length === 0 && (
        <div className="anchor">
          <span className="muted">General issue, not about one passage</span>
          <button className="link" aria-disabled={has("", "")} onClick={() => !has("", "") && add("", "")}>
            {has("", "") ? "Added ✓" : "Add as general note"}
          </button>
        </div>
      )}
      {issue.anchors.map((an, k) => {
        const doc = studio.docs.get(an.doc);
        const unit = doc ? locate(unitsOf(parseBlocks(doc.text)), an.quote) : null;
        const added = has(an.doc, an.quote);
        return (
          <div key={k} className="anchor">
            <button className="link mono" disabled={!unit} onClick={() => unit && studio.openDoc(an.doc, unit.start)}>
              {docLabel(doc, an.doc)}
              {unit ? `:${unit.start}` : " (source changed)"}
            </button>
            {/* aria-disabled, not disabled: a button that disables itself under focus drops focus to the page. */}
            <button
              className="link"
              disabled={!unit}
              aria-disabled={added}
              onClick={() => unit && !added && add(an.doc, an.quote, unit.start, unit.end)}
            >
              {added ? "Added ✓" : "Add as note"}
            </button>
          </div>
        );
      })}
    </div>
  );
}
