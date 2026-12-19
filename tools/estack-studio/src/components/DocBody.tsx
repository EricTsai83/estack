import { Braces, PanelRightOpen } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import type { useTranslation } from "./Translation.tsx";
import { useStudio } from "../context.ts";
import { sourceMap } from "../lib/generated.ts";
import { kindLabel } from "../lib/handoffs.ts";
import { inlineHtml, parseBlocks, plain, sectionRange, unitsOf } from "../lib/markdown.ts";
import type { Handoff } from "../types.ts";

interface Props {
  docKey: string;
  section?: string;
  onPreview: (handoff: Handoff) => void;
  top: boolean;
  translation?: Pick<ReturnType<typeof useTranslation>, "lookup" | "language">;
}

export function DocBody({ docKey, section, onPreview, top, translation }: Props) {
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
  if (!doc) return <div className="muted">{`${docKey} not found`}</div>;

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
  const previewLink = (h: Handoff, token?: string) => {
    const name = (studio.docs.get(h.target)?.title ?? h.target) + (h.section ? " § " + h.section : "");
    return (
      <button
        key={`${h.line}-${h.target}-${h.section ?? ""}`}
        type="button"
        data-ui={token ? undefined : ""}
        aria-haspopup="dialog"
        className={`preview-link k-${h.kind}`}
        title={`Preview ${name} · ${kindLabel(h.kind)}`}
        aria-label={`Preview ${name}`}
        onClick={() => onPreview(h)}
      >
        {token ?? name}
        <PanelRightOpen size={13} />
      </button>
    );
  };

  const passage = (english: string, start: number, column?: number) => {
    const translated = translation?.lookup(start, column);
    const text = translated ?? english;
    const attrs = translated ? { "data-ui": "", lang: translation?.language, dir: "auto" } : {};
    const calls = column === undefined ? handoffs.filter((h) => h.line === start) : [];
    if (!calls.length) return <span {...attrs} dangerouslySetInnerHTML={{ __html: inlineHtml(text) }} />;

    // Use the original code token as the button so selecting the passage keeps its exact wording.
    // Translations that omit the token still get a separate, non-quotable link.
    const tokens = text.split("`");
    const buttons = new Map<number, Handoff>();
    const fallback: Handoff[] = [];
    for (const h of calls) {
      const title = studio.docs.get(h.target)?.title ?? h.target;
      const index = tokens.findLastIndex(
        (token, i) =>
          i % 2 === 1 && (h.kind === "station" ? token === title + ".md" || token.endsWith("/" + title + ".md") : token === title),
      );
      if (index < 0 || buttons.has(index)) fallback.push(h);
      else buttons.set(index, h);
    }
    return (
      <span {...attrs}>
        {tokens.map((token, i) => {
          const h = buttons.get(i);
          if (h) return previewLink(h, token);
          if (i % 2)
            return (
              <code key={i} className={token.length <= 24 ? "nw" : undefined}>
                {token}
              </code>
            );
          return <span key={i} dangerouslySetInnerHTML={{ __html: inlineHtml(token) }} />;
        })}
        {fallback.map((h) => previewLink(h))}
      </span>
    );
  };
  const out: ReactNode[] = [];
  // Lead with the document title and its description. Passage anchors still use source lines.
  const displayBlocks =
    blocks[0]?.type === "front" && blocks[1]?.type === "h" ? [blocks[1], blocks[0], ...blocks.slice(2)] : blocks;
  for (const b of displayBlocks) {
    if (b.end < range[0] || b.start > range[1]) continue;
    const key = `${docKey}-${b.type}-${b.start}`; // never reused across files
    switch (b.type) {
      case "front": {
        const description = b.fields.find(([key]) => key === "description")?.[1];
        if (description) {
          out.push(
            <div key={key} {...unitProps(b.start, b.end, b.fields.map(([k, v]) => k + ": " + v).join(" "))}>
              <div className="atlas-intro">
                <div className="front-field">{passage(description, b.start)}</div>
                <details data-ui>
                  <summary>
                    <Braces size={14} />
                    Properties
                  </summary>
                  {b.fields
                    .filter(([k]) => k !== "description")
                    .map(([k, v]) => (
                      <div key={k}>
                        <code>{k}</code> {v}
                      </div>
                    ))}
                </details>
              </div>
            </div>,
          );
          break;
        }
        out.push(
          <div key={key} {...unitProps(b.start, b.end, b.fields.map(([k, v]) => `${k}: ${v}`).join(" "))}>
            <div className="front">
              <div className="front-note" title="The description stays in context and determines when this skill triggers.">
                <span aria-hidden>{"{ }"}</span> Frontmatter
              </div>
              {b.fields.map(([k, v]) => (
                <div key={k} className="front-field">
                  <span className="front-k">{k}:</span>{" "}
                  {k === "description" ? passage(v, b.start) : <span dangerouslySetInnerHTML={{ __html: inlineHtml(v) }} />}
                </div>
              ))}
            </div>
          </div>,
        );
        break;
      }
      case "h": {
        const Tag = `h${Math.min(b.level + 1, 5)}` as "h2";
        out.push(
          <Tag key={key} {...unitProps(b.start, b.end, b.text)}>
            {passage(b.text, b.start)}
          </Tag>,
        );
        break;
      }
      case "code":
        out.push(
          <pre key={key} {...unitProps(b.start, b.end, b.text)}>
            <code>{b.text}</code>
          </pre>,
        );
        break;
      case "quote":
        out.push(
          <blockquote key={key} {...unitProps(b.start, b.end, b.text)}>
            {passage(b.text, b.start)}
          </blockquote>,
        );
        break;
      case "p":
        out.push(
          <p key={key} {...unitProps(b.start, b.end, b.text)}>
            {passage(b.text, b.start)}
          </p>,
        );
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
        out.push(...handoffs.filter((h) => h.line >= b.start && h.line <= b.end).map((h) => previewLink(h)));
        break;
      case "list":
        out.push(
          <div key={key} className="list">
            {b.items.map((it) => (
              <div key={it.line}>
                <div {...unitProps(it.line, it.endLine, it.text)} style={{ marginLeft: `${(it.indent / 2) * 1.2}em` }}>
                  <div className="li">
                    <span className="bl" aria-hidden>
                      {/\d/.test(it.mark) ? it.mark : "•"}
                    </span>
                    {passage(it.text, it.line)}
                  </div>
                </div>
              </div>
            ))}
          </div>,
        );
        break;
    }
  }
  return <div className="md">{out}</div>;
}
