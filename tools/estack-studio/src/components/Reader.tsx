import { compatibilityFor } from "../lib/compatibility.ts";
import { Check, Copy, Link2, FileText } from "lucide-react";
import { AtlasIndex, AtlasMap, SectionSelect } from "../pages/Atlas.tsx";
import { SkillIcon } from "../pages/Navigation.tsx";
import { SkillPreview } from "./SkillPreview.tsx";
import type { Handoff } from "../types.ts";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStudio } from "../context.ts";
import { readSelection, topBar, type Quote, type Float } from "../lib/selection.ts";
import { groupLabel, plural } from "../lib/i18n.ts";
import { useDocumentTranslation } from "./ReadingTranslation.tsx";
import { isStatic } from "../lib/store.ts";
import { DocBody } from "./DocBody.tsx";

interface Props {
  docKey: string;
  focus: { doc: string; line?: number; nonce: number } | null;
  /** `el` is the first selected passage, for returning focus and keeping it in view. */
  onQuote: (q: Quote, el?: HTMLElement) => void;
  /** Show the first note on the passage that starts at `start` in `doc`; `el` is the passage it was opened from. */
  onOpenNote: (doc: string, start: number, el?: HTMLElement) => void;
}

/** Keyboard stops in the current document. */
const PASSAGE = "[data-start]";

export function Reader({ docKey, focus, onQuote, onOpenNote }: Props) {
  const studio = useStudio();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [preview, setPreview] = useState<Handoff | null>(null);
  const [float, setFloat] = useState<Float | null>(null);
  const doc = studio.docs.get(docKey);
  const { translation, menu, progress } = useDocumentTranslation(docKey, doc?.text ?? "");
  const closePreview = useCallback(() => setPreview(null), []);
  useEffect(closePreview, [docKey, closePreview]);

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
      // Start a section near the top so its first paragraphs are visible, too.
      el.scrollIntoView({ block: el.matches("h2, h3, h4, h5") ? "start" : "center" });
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
          // Focus is on something between passages: move from there in reading order.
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

  if (!doc) return <div className="muted">{`${docKey} not found`}</div>;
  const changed = studio.snap.baseOk && doc.base !== null && doc.base !== doc.text;
  const compatibility = compatibilityFor(doc.key);
  const source = doc.generated ? studio.docs.get(`station:${doc.title}`) : undefined;

  return (
    <div className="reader">
      <AtlasMap doc={doc} onPreview={setPreview} />
      <div className="article-wrap">
        <div className="reader-bar">
          <FileText size={16} />
          <span className="path">{doc.path}</span>
          <button
            className="icon-btn"
            aria-label="Copy path"
            title="Copy path"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(doc.path);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                window.prompt("Copy path", doc.path);
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
          </button>
          <span className="sp" />
          <button
            className="icon-btn share"
            title="Copy link"
            aria-label="Copy link"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.href);
                setShared(true);
                setTimeout(() => setShared(false), 1500);
              } catch {
                window.prompt("Copy link", location.href);
              }
            }}
          >
            {shared ? <Check /> : <Link2 />}
          </button>
          {menu}
        </div>

        <div className="doc-head">
          <h1 tabIndex={-1}>{doc.title}</h1>
          {doc.generated && <span className="badge b-open">Generated</span>}
          {doc.base === null && studio.snap.baseOk && <span className="badge b-new">New file</span>}
          {/* The badge doubles as the key to the bar in the margin beside each changed passage. */}
          {changed && (
            <span className="badge b-chg">
              <i className="chg-swatch" aria-hidden />
              {`Passages with this bar differ from ${studio.snap.baseRef}`}
            </span>
          )}
        </div>
        {compatibility && (
          <div className="compatibility">
            <span className={`badge compat-${compatibility.kind}`}>{compatibility.label}</span>
            <span>{compatibility.detail}</span>
          </div>
        )}
        {progress}
        {source && (
          <div className="gen-note">
            {"This file is generated by "}
            <code>scripts/sync-stations.py</code>
            {" from "}
            <code>{source.path}</code>; edits here are overwritten. Notes left here are attached to the source file.
            <button className="link" onClick={() => studio.openDoc(source.key)}>
              Open the source →
            </button>
          </div>
        )}
        <div ref={bodyRef} className="doc-body" onMouseUp={() => setTimeout(refresh, 0)}>
          <DocBody docKey={docKey} onPreview={setPreview} top translation={translation} />
          <NoteMarks onOpen={onOpenNote} />
        </div>
      </div>
      <AtlasIndex doc={doc} />
      {preview && <SkillPreview first={preview} onClose={closePreview} onQuote={onQuote} />}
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
              Comment <kbd>C</kbd>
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
  a.length === b.length &&
  a.every(
    (m, i) =>
      m.el === b[i].el && m.top === b[i].top && m.left === b[i].left && m.n === b[i].n && m.doc === b[i].doc && m.start === b[i].start,
  );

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
          return {
            top: r.top - base.top + 2,
            left: Math.min(r.right - base.left + 6, base.width - 24),
            n: Number(el.dataset.notes),
            doc: el.dataset.noteDoc ?? el.dataset.doc!,
            start: Number(el.dataset.noteStart ?? el.dataset.start),
            el,
          };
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
          aria-label={m.n > 1 ? `${m.n} notes on this passage, open; press again for the next` : "1 note on this passage, open"}
          title={m.n > 1 ? `Open this passage's notes (${m.n}; press again for the next)` : "Open this passage's note"}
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
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = scroll.current;
    const selected = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !selected || !list.clientHeight) return;
    // Keep the active skill clear of the blurred edges without moving the article.
    const bounds = list.getBoundingClientRect();
    const row = selected.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(list).scrollPaddingTop);
    if (row.top < bounds.top + padding) list.scrollTop -= bounds.top + padding - row.top;
    else if (row.bottom > bounds.bottom - padding) list.scrollTop += row.bottom - bounds.bottom + padding;
  }, [docKey, studio.snap.docs]);

  useLayoutEffect(() => {
    const list = scroll.current!;
    const picker = list.parentElement!;
    const update = () => {
      const remaining = list.scrollHeight - list.clientHeight - list.scrollTop;
      picker.toggleAttribute("data-more-above", list.scrollTop > 1);
      picker.toggleAttribute("data-more-below", remaining > 1);
    };
    const observer = new ResizeObserver(update);
    observer.observe(list);
    observer.observe(list.firstElementChild!);
    list.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", update);
    };
  }, []);

  return (
    <nav className="picker" aria-label="Choose a skill">
      <div className="picker-scroll" ref={scroll}>
        <PickerItems docKey={docKey} onPick={onPick} />
      </div>
    </nav>
  );
}

function PickerItems({ docKey, onPick }: { docKey: string; onPick: (k: string) => void }) {
  const studio = useStudio();
  const groups = useGroups();
  // A snapshot where nothing differs from its base (the published main site) never shows the mark, so its legend goes too.
  const marksChanges = !isStatic || (studio.snap.baseOk && studio.snap.docs.some((d) => d.base !== null && d.base !== d.text));
  return (
    <div className="picker-items">
      {groups.map(({ g, docs }) => (
        <div key={g} className={docs.every((d) => d.generated) ? "generated" : ""}>
          <div className="g" title={groupLabel(g)}>
            {g === "station" ? "Stations" : g === "generated" ? "Generated" : groupLabel(g)}
          </div>
          {docs.map((d) => {
            const info = compatibilityFor(d.key);
            const notes = (studio.annotations.get(d.key) ?? []).length;
            const changed = studio.snap.baseOk && d.base !== null && d.base !== d.text;
            const out = (studio.handoffs.get(d.key) ?? []).length;
            return (
              <button
                key={d.key}
                aria-current={d.key === docKey ? "page" : undefined}
                onClick={() => onPick(d.key)}
                title={d.generated ? `Generated from stations/${d.title}` : d.path}
                aria-label={[
                  d.title,
                  info?.label,
                  d.generated ? "generated" : "",
                  out ? `${plural(out, "handoff", "handoffs")} out` : "",
                  changed ? "differs from the comparison base" : "",
                  notes ? plural(notes, "note", "notes") : "",
                ]
                  .filter(Boolean)
                  .join(", ")}
              >
                <SkillIcon name={d.title} />
                <span className="pk-name">
                  {d.title}
                  {info && <span className={`badge compat-${info.kind}`} title={info.detail}>{info.label}</span>}
                </span>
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
          <span className="pk-n">3</span> handoffs out
        </span>
        {marksChanges && (
          <span>
            <span className="pk-dot chg" /> differs from base
          </span>
        )}
        <span>
          <span className="pk-dot ann" /> has notes
        </span>
      </div>
    </div>
  );
}

/** The picker as one control, for screens too narrow for the side list. */
export function DocSelect({ docKey, onPick }: { docKey: string; onPick: (k: string) => void }) {
  const groups = useGroups();
  const doc = useStudio().docs.get(docKey);
  return (
    <div className="doc-select">
      <span className="muted small">Skills</span>
      <select aria-label="Skills" value={docKey} onChange={(e) => onPick(e.target.value)}>
        {groups.map(({ g, docs }) => (
          <optgroup key={g} label={groupLabel(g)}>
            {docs.map((d) => (
              <option key={d.key} value={d.key}>
                {[d.title, compatibilityFor(d.key)?.label].filter(Boolean).join(" · ")}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {doc && <SectionSelect doc={doc} />}
    </div>
  );
}
