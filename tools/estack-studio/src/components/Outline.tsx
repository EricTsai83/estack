import { useMemo, useState } from "react";
import { useStudio } from "../context.ts";
import { kindLabel } from "../lib/handoffs.ts";
import { groupLabel } from "../lib/i18n.ts";
import { headingAt, parseBlocks, sectionRange } from "../lib/markdown.ts";
import type { Handoff } from "../types.ts";

/** Call-stack outline, built from the handoffs the skills' own wording names. */
export function Outline() {
  const studio = useStudio();
  const roots = useMemo(
    () => studio.snap.docs.filter((d) => d.kind === "skill" && !d.generated && (studio.handoffs.get(d.key) ?? []).length > 0),
    [studio],
  );
  const [allOpen, setAllOpen] = useState<number>(0);
  return (
    <div className="outline">
      <h1 className="sr-only">Call outline</h1>
      <p className="muted">
        One tree per skill that hands off. The trees come straight from the skills' own wording: phrases like "call the Skill tool with" and
        "read <code>stations/…</code>". The grey text is that sentence; each row's location (↗) jumps to it in the source.
      </p>
      <div className="doc-tools">
        <button className="btn" onClick={() => setAllOpen((n) => Math.abs(n) + 1)}>
          Expand first level
        </button>
        <button className="btn" onClick={() => setAllOpen((n) => -(Math.abs(n) + 1))}>
          Collapse all
        </button>
      </div>
      {roots.map((d, k) => (
        <div key={d.key} className="tree-root">
          <DocNode docKey={d.key} ancestors={[d.key]} defaultOpen={k < 2} signal={allOpen} root />
        </div>
      ))}
    </div>
  );
}

function DocNode({
  docKey,
  section,
  ancestors,
  defaultOpen,
  signal,
  root,
}: {
  docKey: string;
  section?: string;
  ancestors: string[];
  defaultOpen: boolean;
  signal: number;
  root?: boolean;
}) {
  const studio = useStudio();
  const doc = studio.docs.get(docKey);
  const [open, setOpen] = useState(defaultOpen);
  const [lastSignal, setLastSignal] = useState(signal);
  if (signal !== lastSignal) {
    setLastSignal(signal);
    if (root) setOpen(signal > 0);
  }
  const groups = useMemo(() => {
    if (!doc) return [];
    const blocks = parseBlocks(doc.text);
    const range = (section && sectionRange(blocks, section)) || [1, Number.MAX_SAFE_INTEGER];
    const list = (studio.handoffs.get(docKey) ?? []).filter((h) => h.line >= range[0] && h.line <= range[1]);
    const out: { heading: string; items: Handoff[] }[] = [];
    for (const h of list) {
      // "" is the part before the first heading; it is named when shown, in the interface language.
      const heading = headingAt(blocks, h.line) ?? "";
      const last = out[out.length - 1];
      if (last && last.heading === heading) last.items.push(h);
      else out.push({ heading, items: [h] });
    }
    return out;
  }, [doc, docKey, section, studio.handoffs]);
  if (!doc) return null;

  const body = groups.length ? (
    <div className="kids">
      {groups.map((g) => (
        <div key={g.heading || "(top)"} className="section">
          <div className="section-h">{g.heading || "(top)"}</div>
          {g.items.map((h, k) => (
            <HandoffNode key={`${h.line}-${h.target}-${k}`} h={h} ancestors={ancestors} />
          ))}
        </div>
      ))}
    </div>
  ) : (
    <div className="kids muted small">{section ? `No further handoffs in § ${section}.` : "No further handoffs here."}</div>
  );

  if (!root) return body;
  const src = `${doc.path} ↗`;
  return (
    <div className="node-wrap" style={srcRoom(src)}>
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="node">
          <span className="tw" aria-hidden>
            ▸
          </span>
          <span className="lbl">{doc.title}</span>
          <span className="badge b-entry">{groupLabel(doc.group)}</span>
          {!(studio.incoming.get(docKey) ?? []).length && (
            <span className="muted small">No other skill calls it; it starts from the user</span>
          )}
        </summary>
        {open && body}
      </details>
      <button className="srcbtn" title="Open this file" onClick={() => studio.openDoc(docKey)}>
        {src}
      </button>
    </div>
  );
}

function HandoffNode({ h, ancestors }: { h: Handoff; ancestors: string[] }) {
  const studio = useStudio();
  const [open, setOpen] = useState(false);
  const target = studio.docs.get(h.target);
  const from = studio.docs.get(h.from);
  const cycle = ancestors.includes(h.target);
  const src = `${from?.path.replace(/^skills\//, "")}:${h.line} ↗`;
  const srcBtn = (
    <button className="srcbtn" title="See this sentence in the source" onClick={() => studio.openDoc(h.from, h.line)}>
      {src}
    </button>
  );
  const row = (
    <>
      <span className="tw" aria-hidden>
        {cycle ? "↩" : "▸"}
      </span>
      <span className={`badge b-${h.kind}`}>{kindLabel(h.kind)}</span>
      <span className="lbl">
        {target?.title ?? h.target}
        {h.section ? ` § ${h.section}` : ""}
      </span>
      {cycle && <span className="badge b-cycle">loop</span>}
      <span className="cond">{h.sentence}</span>
    </>
  );
  if (cycle) {
    return (
      <div className="node-wrap" style={srcRoom(src)}>
        <div className="node leaf" title={[...ancestors, h.target].map((a) => studio.docs.get(a)?.title ?? a).join(" → ")}>
          {row}
        </div>
        {srcBtn}
      </div>
    );
  }
  // The source link sits beside the summary, not inside it: a button inside <summary> is not reachable as a button.
  return (
    <div className="node-wrap" style={srcRoom(src)}>
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="node">{row}</summary>
        {open && <DocNode docKey={h.target} section={h.section} ancestors={[...ancestors, h.target]} defaultOpen signal={0} />}
      </details>
      {srcBtn}
    </div>
  );
}

/** Room on the right of a row for its absolutely placed source link (12px monospace). */
function srcRoom(label: string): React.CSSProperties {
  return { ["--src-w" as string]: `${Math.ceil(label.length * 7) + 16}px` };
}
