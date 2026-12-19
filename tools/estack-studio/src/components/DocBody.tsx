import { useMemo, useState, type ReactNode } from "react";
import type { useTranslation } from "./Translation.tsx";
import { useStudio } from "../context.ts";
import { sourceMap } from "../lib/generated.ts";
import { kindLabel } from "../lib/handoffs.ts";
import { tr } from "../lib/i18n.ts";
import { inlineHtml, parseBlocks, plain, sectionRange, unitsOf } from "../lib/markdown.ts";
import type { Handoff } from "../types.ts";

interface Props {
  docKey: string;
  section?: string;
  /** Documents already open above this one, outermost first. */
  ancestors: string[];
  top: boolean;
  translation?: Pick<ReturnType<typeof useTranslation>, "lookup" | "language">;
}

const MAX_DEPTH = 6;

export function DocBody({ docKey, section, ancestors, top, translation }: Props) {
  const studio = useStudio();
  const doc = studio.docs.get(docKey);
  const blocks = useMemo(() => (doc ? parseBlocks(doc.text) : []), [doc]);
  // A generated copy shows the notes that live on its station source, at the passages they came from.
  const source = doc?.generated ? studio.docs.get(`station:${doc.title}`) : undefined;
  const fromSource = useMemo(() => {
    if (!doc || !source) return null;
    const back = new Map<number, number[]>();
    for (const [g, o] of sourceMap(doc.text, source.text)) back.set(o.line, [...(back.get(o.line) ?? []), g]);
    return back;
  }, [doc, source]);
  const baseSet = useMemo(() => {
    if (!doc || doc.base == null || doc.base === doc.text) return null;
    return new Set(unitsOf(parseBlocks(doc.base)).map((u) => u.plain));
  }, [doc]);
  if (!doc) return <div className="muted">{tr(`找不到 ${docKey}`, `${docKey} not found`)}</div>;

  const range = (section && sectionRange(blocks, section)) || [1, Number.MAX_SAFE_INTEGER];
  const handoffs = studio.handoffs.get(docKey) ?? [];
  // Count notes on the first unit they cover; shade every unit they cover.
  const annotated = new Map<number, number>();
  const spans: [number, number][] = [];
  for (const r of studio.annotations.get(docKey) ?? []) {
    if (!r.unit) continue;
    annotated.set(r.unit.start, (annotated.get(r.unit.start) ?? 0) + 1);
    spans.push([r.unit.start, r.unit.end]);
  }
  /** Units of this copy that carry a station note: the note's own file and line, for opening it. */
  const noteHome = new Map<number, { doc: string; start: number }>();
  if (source && fromSource) {
    const units = unitsOf(blocks);
    for (const r of studio.annotations.get(source.key) ?? []) {
      if (!r.unit) continue;
      const lines: number[] = [];
      for (let l = r.unit.start; l <= r.unit.end; l++) lines.push(...(fromSource.get(l) ?? []));
      if (!lines.length) continue;
      const first = units.find((u) => u.end >= Math.min(...lines));
      if (!first) continue;
      annotated.set(first.start, (annotated.get(first.start) ?? 0) + 1);
      if (!noteHome.has(first.start)) noteHome.set(first.start, { doc: source.key, start: r.unit.start });
      spans.push([Math.min(...lines), Math.max(...lines)]);
    }
  }

  const unitProps = (start: number, end: number, raw: string) => {
    const cls: string[] = ["unit"];
    if (baseSet && studio.snap.baseOk && !baseSet.has(plain(raw))) cls.push("chg");
    if (spans.some(([a, b]) => start >= a && start <= b)) cls.push("ann");
    return {
      className: cls.join(" "),
      "data-doc": docKey,
      "data-start": start,
      "data-end": end,
      "data-top": top ? "1" : undefined,
      // Passages take focus from the keyboard (j / k), after a jump, and when a draft closes; never a Tab stop.
      tabIndex: -1,
      "data-notes": annotated.get(start) || undefined,
      "data-note-doc": noteHome.get(start)?.doc,
      "data-note-start": noteHome.get(start)?.start,
      "data-drafting": studio.drafting?.doc === docKey && studio.drafting.start === start ? "" : undefined,
    };
  };
  const boxes = (start: number, end: number) =>
    handoffs.filter((h) => h.line >= start && h.line <= end).map((h, k) => <HandoffBox key={`${h.line}-${h.target}-${k}`} h={h} ancestors={ancestors} />);

  const passage = (english: string, start: number, column?: number) => {
    const translated = translation?.lookup(start, column);
    return translated
      ? <span data-ui="" lang={translation?.language} dir="auto" dangerouslySetInnerHTML={{ __html: inlineHtml(translated) }} />
      : <span dangerouslySetInnerHTML={{ __html: inlineHtml(english) }} />;
  };
  const out: ReactNode[] = [];
  for (const b of blocks) {
    if (b.end < range[0] || b.start > range[1]) continue;
    const key = `${docKey}-${b.type}-${b.start}`; // never reused across files
    switch (b.type) {
      case "front":
        out.push(
          <div key={key} {...unitProps(b.start, b.end, b.fields.map(([k, v]) => `${k}: ${v}`).join(" "))}>
            <div className="front">
              <div className="front-note">{tr("frontmatter：description 一直都在 context 裡，決定這個 skill 什麼時候觸發", "frontmatter: the description is always in context and decides when this skill triggers")}</div>
              {b.fields.map(([k, v]) => (
                <div key={k} className="front-field">
                  <span className="front-k">{k}:</span> {k === "description" ? passage(v, b.start) : <span dangerouslySetInnerHTML={{ __html: inlineHtml(v) }} />}
                </div>
              ))}
            </div>
          </div>,
        );
        break;
      case "h": {
        const Tag = (`h${Math.min(b.level + 1, 5)}`) as "h2";
        out.push(<Tag key={key} {...unitProps(b.start, b.end, b.text)}>{passage(b.text, b.start)}</Tag>);
        break;
      }
      case "code":
        out.push(<pre key={key} {...unitProps(b.start, b.end, b.text)}><code>{b.text}</code></pre>);
        break;
      case "quote":
        out.push(<blockquote key={key} {...unitProps(b.start, b.end, b.text)}>{passage(b.text, b.start)}</blockquote>);
        break;
      case "p":
        out.push(<p key={key} {...unitProps(b.start, b.end, b.text)}>{passage(b.text, b.start)}</p>);
        out.push(...boxes(b.start, b.end));
        break;
      case "table":
        out.push(
          <div key={key} className="table-wrap">
            <table>
              <tbody>
                {b.rows.map((r, k) => (
                  <tr key={r.line} {...unitProps(r.line, r.line, r.cells.join(" | "))}>
                    {r.cells.map((c, j) => (k === 0 ? <th key={j}>{passage(c, r.line, j)}</th> : <td key={j}>{passage(c, r.line, j)}</td>))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        out.push(...boxes(b.start, b.end));
        break;
      case "list":
        out.push(
          <div key={key} className="list">
            {b.items.map((it) => (
              <div key={it.line}>
                <div {...unitProps(it.line, it.endLine, it.text)} style={{ marginLeft: `${(it.indent / 2) * 1.2}em` }}>
                  <div className="li">
                    <span className="bl" aria-hidden>{/\d/.test(it.mark) ? it.mark : "•"}</span>
                    {passage(it.text, it.line)}
                  </div>
                </div>
                {boxes(it.line, it.endLine)}
              </div>
            ))}
          </div>,
        );
        break;
    }
  }
  // The skills are written in English inside a Chinese page; screen readers switch voice here.
  return <div className="md" lang="en">{out}</div>;
}

/** Boxes the reader opened, so leaving a document and coming back (or going back) keeps them open. */
const openBoxes = new Set<string>();

function HandoffBox({ h, ancestors }: { h: Handoff; ancestors: string[] }) {
  const studio = useStudio();
  const id = `${ancestors.join(">")}|${h.line}|${h.target}|${h.section ?? ""}`;
  const [open, setOpenState] = useState(() => openBoxes.has(id));
  const setOpen = (v: boolean) => {
    if (v) openBoxes.add(id);
    else openBoxes.delete(id);
    setOpenState(v);
  };
  const target = studio.docs.get(h.target);
  const name = (target?.title ?? h.target) + (h.section ? ` § ${h.section}` : "");
  const cycle = ancestors.includes(h.target);
  const cycleLine = cycle && target && h.section ? sectionRange(parseBlocks(target.text), h.section)?.[0] : undefined;
  return (
    <details className={`handoff k-${h.kind}`} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      {/* The sentence is printed just above the box, so the box names only the target. */}
      <summary title={h.sentence}>
        <span className="tw" aria-hidden>▸</span>
        <span className={`badge b-${h.kind}`}>{kindLabel(h.kind)}</span>
        <span className="nm">{name}</span>
        {cycle && <span className="badge b-cycle">{tr("迴圈", "loop")}</span>}
        <span className="muted small">{open ? tr("收起", "Collapse") : tr("就地展開", "Expand here")}</span>
      </summary>
      {open && (
        <div className="nested">
          {cycle ? (
            <div className="cycle-note">
              <b>{target?.title}</b>
              {tr(" 已經在上層展開，這裡形成迴圈：", " is already expanded above; this is a loop: ")}
              {[...ancestors, h.target].map((a) => studio.docs.get(a)?.title ?? a).join(" → ")}
              {h.section ? tr(`（§ ${h.section}）`, ` (§ ${h.section})`) : ""}
              {tr("。", ". ")}
              <button className="link" onClick={() => studio.openDoc(h.target, cycleLine)}>
                {tr("跳到", "Go to")}
                {h.section ? ` § ${h.section}` : ` ${target?.title}`}
              </button>
            </div>
          ) : ancestors.length >= MAX_DEPTH ? (
            <div className="cycle-note">
              {tr(`已經展開 ${MAX_DEPTH} 層。`, `Already ${MAX_DEPTH} levels deep. `)}
              <button className="link" onClick={() => studio.openDoc(h.target)}>
                {tr(`單獨打開 ${target?.title}`, `Open ${target?.title} on its own`)}
              </button>
            </div>
          ) : (
            <>
              <div className="nested-head">
                <span>{target?.path}{h.section ? tr(` · 只顯示 § ${h.section}`, ` · only § ${h.section}`) : ""}</span>
                <button className="link" onClick={() => studio.openDoc(h.target)}>{tr("單獨打開", "Open on its own")}</button>
              </div>
              <DocBody docKey={h.target} section={h.section} ancestors={[...ancestors, h.target]} top={false} />
            </>
          )}
        </div>
      )}
    </details>
  );
}
