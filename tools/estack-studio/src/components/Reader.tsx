import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useStudio, type Studio } from "../context.ts";
import { remapToSource } from "../lib/generated.ts";
import { groupLabel, locale, plural, tr } from "../lib/i18n.ts";
import { languages, preferredLanguage, useTranslation } from "./Translation.tsx";
import { isStatic } from "../lib/store.ts";
import { DocBody } from "./DocBody.tsx";

export interface Quote {
  doc: string;
  quote: string;
  line: number;
  endLine: number;
}

interface Props {
  docKey: string;
  focus: { doc: string; line?: number; nonce: number } | null;
  /** `el` is the first selected passage, for returning focus and keeping it in view. */
  onQuote: (q: Quote, el?: HTMLElement) => void;
  /** Show the first note on the passage that starts at `start` in `doc`; `el` is the passage it was opened from. */
  onOpenNote: (doc: string, start: number, el?: HTMLElement) => void;
}

/** Every passage, including those inside handoff boxes opened in place. */
const PASSAGE = "[data-start]";

const MAX_QUOTE = 4000;

/** The bottom of the sticky top bar, which grows when it wraps on narrow screens. */
const topBar = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--top")) || 52;

type Float = { x: number; y: number; el?: HTMLElement } & ({ ok: true; q: Quote } | { ok: false; reason: string });

/**
 * The selected source text: inline handoff boxes (another file, and interface labels), list marks and
 * other interface text are left out, and table cells keep their separators.
 */
function selectedText(range: Range): string {
  const frag = range.cloneContents();
  frag.querySelectorAll("details.handoff, .bl, .front-note, [data-ui]").forEach((e) => e.remove());
  const units = [...frag.querySelectorAll<HTMLElement>("[data-start]")].filter((u) => !u.parentElement?.closest("[data-start]"));
  const text = (el: Element | DocumentFragment) => {
    const cells = [...el.querySelectorAll("th, td")];
    if (cells.length) return cells.map((c) => (c.textContent ?? "").trim()).join(" | ");
    const fields = [...el.querySelectorAll(".front-field")];
    if (fields.length) return fields.map((f) => (f.textContent ?? "").trim()).join("\n");
    return el.textContent ?? "";
  };
  const raw = units.length ? units.map(text).join("\n") : text(frag);
  return raw.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
}

/** Why a quote cannot be commented as one piece, if it cannot: on a generated copy, generator text and station text go to different files. */
function mixedReason(studio: Studio, q: Quote): string | null {
  const d = studio.docs.get(q.doc);
  const source = d?.generated ? studio.docs.get(`station:${d.title}`) : undefined;
  if (!d || !source || remapToSource(d.text, source.text, q).kind !== "mixed") return null;
  return tr("選取混了產生器加的文字和原檔文字，請分開選", "Selection mixes generator text and source text; select them separately");
}

/** The selection inside `root` as a quote, or why it cannot be one. */
function readSelection(root: HTMLElement, studio: Studio): Float | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  if ([sel.anchorNode, sel.focusNode].some(n => (n instanceof Element ? n : n?.parentElement)?.closest("[data-ui]"))) return null;
  if ([...root.querySelectorAll("[data-ui][lang]")].some(el => range.intersectsNode(el))) return null;
  const unitOf = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>("[data-doc][data-start]") ?? null;
  const a = unitOf(sel.anchorNode);
  const b = unitOf(sel.focusNode);
  // The button sits above the selection; when its top has scrolled away, beside the end you dragged to.
  const rect = range.getBoundingClientRect();
  // Kept clear of the screen edges (the button is centred on x and can be wide when it explains a refusal).
  const clampX = (x: number) => Math.min(Math.max(x, 150), innerWidth - 150);
  let at = { x: clampX(rect.left + rect.width / 2), y: rect.top };
  if (rect.top < topBar() + 40 && sel.focusNode) {
    const caret = document.createRange();
    caret.setStart(sel.focusNode, sel.focusOffset);
    const c = caret.getClientRects()[0];
    if (c) at = { x: clampX(c.left), y: c.top };
  }
  if (!a || !b) return null;
  if (a.dataset.doc !== b.dataset.doc) return { ...at, ok: false, reason: tr("選取範圍跨了兩個檔案，請只選一個檔案裡的文字", "Selection spans two files; select text in one file") };
  const text = selectedText(range);
  if (text.length < 2) return null;
  if (text.length > MAX_QUOTE) return { ...at, ok: false, reason: tr(`選取超過 ${MAX_QUOTE} 字，請分段評論`, `Selection is over ${MAX_QUOTE} characters; comment in parts`) };
  const lines = [a, b].flatMap((el) => [Number(el.dataset.start), Number(el.dataset.end)]);
  const first = a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? b : a;
  const q = { doc: a.dataset.doc!, quote: text, line: Math.min(...lines), endLine: Math.max(...lines) };
  const mixed = mixedReason(studio, q);
  if (mixed) return { ...at, ok: false, reason: mixed };
  return { ...at, el: first, ok: true, q };
}

function TranslationProgress({ translation, active }: { translation: ReturnType<typeof useTranslation>; active: boolean }) {
  const { limit } = translation;
  if (limit && (!active || translation.completed < translation.total)) {
    const time = new Date(limit.retryAt).toLocaleString(locale(), {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    return (
      <div role="status" className="translation-progress small muted">
        {limit.kind === "daily"
          ? tr(`今天的翻譯額度已用完，預計 ${time} 恢復。`, `Daily translation limit reached. Expected to resume ${time}.`)
          : tr(`翻譯請求過多，已暫停至 ${time}。`, `Too many translation requests. Translation paused until ${time}.`)}
      </div>
    );
  }
  const { completed, total, waiting, failure, retry } = translation;
  const message = failure ? tr("翻譯已暫停，未完成的段落保留英文。", "Translation paused. Untranslated passages remain in English.")
    : waiting ? tr("正在等候翻譯服務，稍後自動繼續。", "Waiting for the translation service. Resuming automatically.")
    : completed === total ? tr("翻譯完成", "Translation complete")
    : tr("翻譯中…", "Translating…");
  return (
    <div className="translation-progress row small muted">
      <progress value={completed} max={total} aria-label={tr("翻譯進度", "Translation progress")} />
      <span role="status">{completed} / {total} · {message}</span>
      {failure && <button type="button" className="link" onClick={retry}>{tr("繼續翻譯", "Resume translation")}</button>}
    </div>
  );
}

export function Reader({ docKey, focus, onQuote, onOpenNote }: Props) {
  const studio = useStudio();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [translatedDoc, setTranslatedDoc] = useState<string | null>(null);
  const translationMode = translatedDoc === docKey;
  const [language, setLanguage] = useState(preferredLanguage);
  const [float, setFloat] = useState<Float | null>(null);
  const doc = studio.docs.get(docKey);
  const enabled = !isStatic || !!window.__STUDIO_TRANSLATION__;
  const translation = useTranslation(docKey, doc?.text ?? "", language, translationMode, enabled);
  const canShowSaved = !!translation.limit && translation.completed > 0;
  useEffect(() => {
    if (translationMode && translation.limit && !translation.completed) setTranslatedDoc(null);
  }, [translationMode, translation.limit, translation.completed]);

  useEffect(() => {
    if (!focus || focus.doc !== docKey || !bodyRef.current) return;
    if (!focus.line) {
      window.scrollTo({ top: 0 });
      bodyRef.current.closest(".reader")?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
      return;
    }
    const line = focus.line;
    const hits = Array.from(bodyRef.current.querySelectorAll<HTMLElement>('[data-top="1"][data-start]')).filter(
      (el) => Number(el.dataset.start) <= line && Number(el.dataset.end) >= line,
    );
    const el = hits[hits.length - 1];
    if (el) {
      // The passage takes focus, so J / K and C continue from where the jump landed.
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "center" });
      el.classList.remove("flash");
      void el.offsetWidth;
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 1700);
    }
  }, [focus, docKey]);

  const refresh = useCallback(() => {
    if (bodyRef.current?.offsetParent) setFloat(readSelection(bodyRef.current, studio));
  }, [studio]);

  // Mouse selections show the button on release; keyboard selections (Shift + arrows) after a pause.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const onChange = () => {
      clearTimeout(t);
      t = setTimeout(refresh, 300);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      clearTimeout(t);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [refresh]);

  // Read the selection at the moment of the click or key press, never a copy from before it changed.
  const commit = useCallback(() => {
    const body = bodyRef.current;
    if (!body?.offsetParent) return;
    const now = readSelection(body, studio);
    if (!now?.ok) {
      setFloat(now);
      return;
    }
    onQuote(now.q, now.el);
    window.getSelection()?.removeAllRanges();
    setFloat(null);
  }, [onQuote, studio]);

  // Keyboard reading: j / k move between passages; C comments on the selection, or on the whole focused passage.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable], dialog")) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const body = bodyRef.current;
      if (!body?.offsetParent) return;
      const key = e.key.toLowerCase();
      const focused = document.activeElement instanceof HTMLElement ? document.activeElement.closest<HTMLElement>(PASSAGE) : null;
      const current = focused && body.contains(focused) ? focused : null;
      if (key === "j" || key === "k") {
        const list = [...body.querySelectorAll<HTMLElement>(PASSAGE)].filter((el) => el.offsetParent);
        const at = current ? list.indexOf(current) : -1;
        const here = document.activeElement;
        let next: HTMLElement | undefined;
        if (at >= 0) next = list[at + (key === "j" ? 1 : -1)];
        else if (here instanceof HTMLElement && here !== document.body && body.contains(here)) {
          // Focus is on something between passages (a handoff box's summary): move from there in reading order.
          const after = (el: HTMLElement) => !!(here.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
          next = key === "j" ? list.find(after) : list.filter((el) => !after(el)).pop();
        } else next = list.find((el) => el.getBoundingClientRect().top >= topBar());
        if (!next) return;
        e.preventDefault();
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest" });
        return;
      }
      // Enter on a passage that has notes opens them, like its count mark.
      if (key === "enter" && current?.dataset.notes && current === document.activeElement) {
        e.preventDefault();
        onOpenNote(current.dataset.noteDoc ?? current.dataset.doc!, Number(current.dataset.noteStart ?? current.dataset.start), current);
        return;
      }
      if (key !== "c") return;
      if (readSelection(body, studio)) {
        e.preventDefault();
        commit();
      } else if (current) {
        e.preventDefault();
        const range = document.createRange();
        range.selectNodeContents(current);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        commit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit, onOpenNote, studio]);

  useEffect(() => {
    const clear = () => setFloat((f) => (f ? { ...f, y: -999 } : f));
    const back = () => refresh();
    window.addEventListener("scroll", clear, { passive: true });
    window.addEventListener("scrollend", back);
    return () => {
      window.removeEventListener("scroll", clear);
      window.removeEventListener("scrollend", back);
    };
  }, [refresh]);

  if (!doc) return <div className="muted">{tr(`找不到 ${docKey}`, `${docKey} not found`)}</div>;
  const out = (studio.handoffs.get(docKey) ?? []).length;
  const inc = (studio.incoming.get(docKey) ?? []).length;
  const changed = studio.snap.baseOk && doc.base !== null && doc.base !== doc.text;
  const source = doc.generated ? studio.docs.get(`station:${doc.title}`) : undefined;

  return (
    <div className="reader">
      <div className="doc-head">
        <span className={`badge ${doc.kind === "station" ? "b-station" : "b-call"}`}>{doc.kind === "station" ? "station" : "skill"}</span>
        <h1 tabIndex={-1}>{doc.title}</h1>
        <span className="path">{doc.path}</span>
        {enabled && <>
          <label>{tr("翻成 ", "Translate into ")}
            <select disabled={!!translation.limit} value={language} onChange={e => setLanguage(e.target.value as keyof typeof languages)}>
              {Object.entries(languages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <button type="button" className="btn" disabled={!!translation.limit && !translationMode && !canShowSaved} aria-pressed={translationMode} onClick={() => setTranslatedDoc(translationMode ? null : docKey)}>
            {translationMode ? tr("看英文原文", "Show English")
              : canShowSaved ? tr("看已儲存的翻譯", "Show saved translations")
              : translation.limit ? tr("翻譯暫停中", "Translation paused") : tr("翻譯整篇", "Translate document")}
          </button>
        </>}
        {doc.generated && <span className="badge b-open">{tr("自動產生", "Generated")}</span>}
        {doc.base === null && studio.snap.baseOk && <span className="badge b-new">{tr("新檔案", "New file")}</span>}
        {/* The badge doubles as the key to the bar in the margin beside each changed passage. */}
        {changed && (
          <span className="badge b-chg">
            <i className="chg-swatch" aria-hidden />
            {tr(`左邊有這條線的段落跟 ${studio.snap.baseRef} 不同`, `Passages with this bar differ from ${studio.snap.baseRef}`)}
          </span>
        )}
      </div>
      {(translation.limit || (translationMode && translation.total > 0)) && <TranslationProgress translation={translation} active={translationMode} />}
      {source && (
        <div className="gen-note">
          {tr("這個檔案由 ", "This file is generated by ")}
          <code>scripts/sync-stations.py</code>
          {tr(" 從 ", " from ")}
          <code>{source.path}</code>
          {tr(
            " 產生，直接改會被覆蓋。在這裡留的評論會自動改掛到原檔。",
            "; edits here are overwritten. Notes left here are attached to the source file.",
          )}
          <button className="link" onClick={() => studio.openDoc(source.key)}>
            {tr("打開原檔 →", "Open the source →")}
          </button>
        </div>
      )}
      <div className="doc-tools">
        <span className="muted">
          {tr(`往下交接 ${out} 個 · 被 ${inc} 處呼叫`, `${plural(out, "handoff", "handoffs")} out · called from ${plural(inc, "place", "places")}`)}
        </span>
        <button
          className="btn"
          onClick={() =>
            bodyRef.current?.querySelectorAll<HTMLDetailsElement>("details.handoff").forEach((d) => {
              if (!d.parentElement?.closest("details.handoff")) d.open = true;
            })
          }
        >
          {tr("展開這一層", "Expand this level")}
        </button>
        <button className="btn" onClick={() => bodyRef.current?.querySelectorAll<HTMLDetailsElement>("details.handoff").forEach((d) => (d.open = false))}>
          {tr("全部收合", "Collapse all")}
        </button>
        <span className="muted hint">
          {tr("選取文字，或用 ", "Select text, or move to a passage with ")}
          <kbd>J</kbd> <kbd>K</kbd>
          {tr(" 移到一段，再按 ", "; press ")}
          <kbd>C</kbd>
          {tr(" 評論，", " to comment, ")}
          <kbd>Enter</kbd>
          {tr(" 看這段的評論", " to see its notes")}
        </span>
      </div>
      {inc > 0 && (
        <div className="incoming">
          <span className="muted">{tr("誰會走到這裡：", "Who gets here:")}</span>
          {(studio.incoming.get(docKey) ?? []).map((h, k) => (
            <button key={k} className="chip" onClick={() => studio.openDoc(h.from, h.line)} title={h.sentence}>
              {studio.docs.get(h.from)?.title}:{h.line}
              {h.section ? ` → § ${h.section}` : ""}
            </button>
          ))}
        </div>
      )}
      <div ref={bodyRef} className="doc-body" onMouseUp={() => setTimeout(refresh, 0)}>
        <DocBody docKey={docKey} ancestors={[docKey]} top translation={translationMode ? translation : undefined} />
        <NoteMarks onOpen={onOpenNote} />
      </div>
      {float && float.y > 0 && (
        <button
          className={`float-comment ${float.ok ? "" : "no"}`}
          style={{ left: float.x, top: Math.max(8, float.y - 40) }}
          onMouseDown={(e) => e.preventDefault()}
          disabled={!float.ok}
          onClick={commit}
        >
          {float.ok ? (
            <>
              {tr("評論這段", "Comment")} <kbd>C</kbd>
            </>
          ) : (
            float.reason
          )}
        </button>
      )}
    </div>
  );
}

type Mark = { top: number; left: number; n: number; doc: string; start: number; el: HTMLElement };
const sameMarks = (a: Mark[], b: Mark[]) =>
  a.length === b.length && a.every((m, i) => m.el === b[i].el && m.top === b[i].top && m.left === b[i].left && m.n === b[i].n && m.doc === b[i].doc && m.start === b[i].start);

/**
 * The note counts beside annotated passages, as buttons that open the note. They are placed over the
 * margin by measuring the passages, so every kind of passage (paragraph, list item, table row) gets one.
 */
function NoteMarks({ onOpen }: { onOpen: (doc: string, start: number, el?: HTMLElement) => void }) {
  const studio = useStudio();
  const [marks, setMarks] = useState<Mark[]>([]);
  // Its own element's parent is the document body: attached before this effect runs, unlike a ref from the parent.
  const own = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = own.current?.parentElement;
    if (!body) return;
    const measure = () => {
      const base = body.getBoundingClientRect();
      const next = [...body.querySelectorAll<HTMLElement>(".unit[data-notes]")]
        .filter((el) => el.offsetParent)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top - base.top + 2, left: Math.min(r.right - base.left + 6, base.width - 24), n: Number(el.dataset.notes), doc: el.dataset.noteDoc ?? el.dataset.doc!, start: Number(el.dataset.noteStart ?? el.dataset.start), el };
        });
      setMarks((old) => (sameMarks(old, next) ? old : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    return () => ro.disconnect();
  }, [studio]);
  return (
    <div className="note-marks" data-ui ref={own}>
      {marks.map((m) => (
        <button
          key={`${m.doc}:${m.start}:${m.top}`}
          className="note-mark"
          style={{ top: m.top, left: m.left }}
          aria-label={
            m.n > 1
              ? tr(`這段有 ${m.n} 則評論，打開；再按一次換下一則`, `${m.n} notes on this passage, open; press again for the next`)
              : tr("這段有 1 則評論，打開", "1 note on this passage, open")
          }
          title={
            m.n > 1
              ? tr(`打開這段的評論（共 ${m.n} 則，再按一次換下一則）`, `Open this passage's notes (${m.n}; press again for the next)`)
              : tr("打開這段的評論", "Open this passage's note")
          }
          onClick={() => onOpen(m.doc, m.start, m.el)}
        >
          {m.n}
        </button>
      ))}
    </div>
  );
}

function useGroups() {
  const studio = useStudio();
  return studio.snap.groups.map((g) => ({ g, docs: studio.snap.docs.filter((d) => d.group === g) })).filter((x) => x.docs.length);
}

export function Picker({ docKey, onPick }: { docKey: string; onPick: (k: string) => void }) {
  const studio = useStudio();
  const groups = useGroups();
  // A snapshot where nothing differs from its base (the published main site) never shows the mark, so its legend goes too.
  const marksChanges = !isStatic || (studio.snap.baseOk && studio.snap.docs.some((d) => d.base !== null && d.base !== d.text));
  return (
    <nav className="picker" aria-label={tr("選擇 skill", "Choose a skill")}>
      {groups.map(({ g, docs }) => (
        <div key={g} className={docs.every((d) => d.generated) ? "generated" : ""}>
          <div className="g">{groupLabel(g)}</div>
          {docs.map((d) => {
            const notes = (studio.annotations.get(d.key) ?? []).length;
            const changed = studio.snap.baseOk && d.base !== null && d.base !== d.text;
            const out = (studio.handoffs.get(d.key) ?? []).length;
            return (
              <button
                key={d.key}
                aria-current={d.key === docKey ? "page" : undefined}
                onClick={() => onPick(d.key)}
                title={d.generated ? tr(`由 stations/${d.title} 自動產生`, `Generated from stations/${d.title}`) : d.path}
                aria-label={[
                  d.title,
                  d.generated ? tr("自動產生", "generated") : "",
                  out ? tr(`往下交接 ${out} 個`, `${plural(out, "handoff", "handoffs")} out`) : "",
                  changed ? tr("跟比較基準不同", "differs from the comparison base") : "",
                  notes ? tr(`${notes} 則評論`, plural(notes, "note", "notes")) : "",
                ]
                  .filter(Boolean)
                  .join(tr("，", ", "))}
              >
                <span className="pk-name">{d.title}</span>
                {out > 0 && <span className="pk-n">{out}</span>}
                {/* Each mark keeps its own slot and shape, so one mark alone is never mistaken for the other. */}
                <span className="pk-dots" aria-hidden>
                  <span className={`pk-dot chg ${changed ? "" : "off"}`} />
                  <span className={`pk-dot ann ${notes > 0 ? "" : "off"}`} />
                </span>
              </button>
            );
          })}
        </div>
      ))}
      <div className="legend" aria-hidden>
        <span>
          <span className="pk-n">3</span> {tr("往下交接數", "handoffs out")}
        </span>
        {marksChanges && (
          <span>
            <span className="pk-dot chg" /> {tr("跟比較基準不同", "differs from base")}
          </span>
        )}
        <span>
          <span className="pk-dot ann" /> {tr("有評論", "has notes")}
        </span>
      </div>
    </nav>
  );
}

/** The picker as one control, for screens too narrow for the side list. */
export function DocSelect({ docKey, onPick }: { docKey: string; onPick: (k: string) => void }) {
  const groups = useGroups();
  return (
    <label className="doc-select">
      <span className="muted small">{tr("檔案", "File")}</span>
      <select value={docKey} onChange={(e) => onPick(e.target.value)}>
        {groups.map(({ g, docs }) => (
          <optgroup key={g} label={groupLabel(g)}>
            {docs.map((d) => (
              <option key={d.key} value={d.key}>
                {d.title}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
