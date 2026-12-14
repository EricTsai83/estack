import { useMemo, useState, type ReactNode } from "react";
import { useStudio } from "../context.ts";
import { KIND_LABEL } from "../lib/handoffs.ts";
import { inlineHtml, parseBlocks, plain, sectionRange, unitsOf } from "../lib/markdown.ts";
import type { Handoff } from "../types.ts";

interface Props {
  docKey: string;
  section?: string;
  /** Documents already open above this one, outermost first. */
  ancestors: string[];
  top: boolean;
}

const MAX_DEPTH = 6;

export function DocBody({ docKey, section, ancestors, top }: Props) {
  const studio = useStudio();
  const doc = studio.docs.get(docKey);
  const blocks = useMemo(() => (doc ? parseBlocks(doc.text) : []), [doc]);
  const baseSet = useMemo(() => {
    if (!doc || doc.base == null || doc.base === doc.text) return null;
    return new Set(unitsOf(parseBlocks(doc.base)).map((u) => u.plain));
  }, [doc]);
  if (!doc) return <div className="muted">找不到 {docKey}</div>;

  const range = (section && sectionRange(blocks, section)) || [1, Number.MAX_SAFE_INTEGER];
  const handoffs = studio.handoffs.get(docKey) ?? [];
  const annotated = new Map<number, number>();
  for (const r of studio.annotations.get(docKey) ?? []) if (r.unit) annotated.set(r.unit.start, (annotated.get(r.unit.start) ?? 0) + 1);

  const unitProps = (start: number, end: number, raw: string) => {
    const cls: string[] = ["unit"];
    if (baseSet && !baseSet.has(plain(raw))) cls.push("chg");
    if (annotated.has(start)) cls.push("ann");
    return {
      className: cls.join(" "),
      "data-doc": docKey,
      "data-start": start,
      "data-end": end,
      "data-top": top ? "1" : undefined,
      "data-notes": annotated.get(start) || undefined,
    };
  };
  const boxes = (start: number, end: number) =>
    handoffs.filter((h) => h.line >= start && h.line <= end).map((h, k) => <HandoffBox key={`${h.line}-${h.target}-${k}`} h={h} ancestors={ancestors} />);

  const out: ReactNode[] = [];
  for (const b of blocks) {
    if (b.end < range[0] || b.start > range[1]) continue;
    const key = `${b.type}-${b.start}`;
    switch (b.type) {
      case "front":
        out.push(
          <div key={key} {...unitProps(b.start, b.end, b.fields.map(([k, v]) => `${k}: ${v}`).join(" "))}>
            <div className="front">
              <div className="front-note">frontmatter：description 一直都在 context 裡，決定這個 skill 什麼時候觸發</div>
              {b.fields.map(([k, v]) => (
                <div key={k}>
                  <span className="front-k">{k}:</span> <span dangerouslySetInnerHTML={{ __html: inlineHtml(v) }} />
                </div>
              ))}
            </div>
          </div>,
        );
        break;
      case "h": {
        const Tag = (`h${Math.min(b.level + 1, 5)}`) as "h2";
        out.push(<Tag key={key} {...unitProps(b.start, b.end, b.text)} dangerouslySetInnerHTML={{ __html: inlineHtml(b.text) }} />);
        break;
      }
      case "code":
        out.push(<pre key={key} {...unitProps(b.start, b.end, b.text)}><code>{b.text}</code></pre>);
        break;
      case "quote":
        out.push(<blockquote key={key} {...unitProps(b.start, b.end, b.text)} dangerouslySetInnerHTML={{ __html: inlineHtml(b.text) }} />);
        break;
      case "p":
        out.push(<p key={key} {...unitProps(b.start, b.end, b.text)} dangerouslySetInnerHTML={{ __html: inlineHtml(b.text) }} />);
        out.push(...boxes(b.start, b.end));
        break;
      case "table":
        out.push(
          <div key={key} className="table-wrap">
            <table>
              <tbody>
                {b.rows.map((r, k) => (
                  <tr key={r.line} {...unitProps(r.line, r.line, r.cells.join(" | "))}>
                    {r.cells.map((c, j) => (k === 0 ? <th key={j} dangerouslySetInnerHTML={{ __html: inlineHtml(c) }} /> : <td key={j} dangerouslySetInnerHTML={{ __html: inlineHtml(c) }} />))}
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
                    <span className="bl">{/\d/.test(it.mark) ? it.mark : "•"}</span>
                    <span dangerouslySetInnerHTML={{ __html: inlineHtml(it.text) }} />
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
  return <div className="md">{out}</div>;
}

function HandoffBox({ h, ancestors }: { h: Handoff; ancestors: string[] }) {
  const studio = useStudio();
  const [open, setOpen] = useState(false);
  const target = studio.docs.get(h.target);
  const name = (target?.title ?? h.target) + (h.section ? ` § ${h.section}` : "");
  const cycle = ancestors.includes(h.target);
  return (
    <details className={`handoff k-${h.kind}`} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="tw">▸</span>
        <span className={`badge b-${h.kind}`}>{KIND_LABEL[h.kind]}</span>
        <span className="nm">{name}</span>
        {cycle && <span className="badge b-cycle">迴圈</span>}
        <span className="cond">{h.sentence}</span>
      </summary>
      {open && (
        <div className="nested">
          {cycle ? (
            <div className="cycle-note">
              <b>{target?.title}</b> 已經在上層展開，這裡形成迴圈：{[...ancestors, h.target].map((a) => studio.docs.get(a)?.title ?? a).join(" → ")}
              {h.section ? `（§ ${h.section}）` : ""}。往上捲就能讀到那一段。
            </div>
          ) : ancestors.length >= MAX_DEPTH ? (
            <div className="cycle-note">已經展開 {MAX_DEPTH} 層。<button className="link" onClick={() => studio.openDoc(h.target)}>單獨打開 {target?.title}</button></div>
          ) : (
            <>
              <div className="nested-head">
                <span>{target?.path}{h.section ? ` · 只顯示 § ${h.section}` : ""}</span>
                <button className="link" onClick={() => studio.openDoc(h.target)}>單獨打開</button>
              </div>
              <DocBody docKey={h.target} section={h.section} ancestors={[...ancestors, h.target]} top={false} />
            </>
          )}
        </div>
      )}
    </details>
  );
}
