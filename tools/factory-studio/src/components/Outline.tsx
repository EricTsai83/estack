import { useMemo, useState } from "react";
import { useStudio } from "../context.ts";
import { KIND_LABEL } from "../lib/handoffs.ts";
import { headingAt, parseBlocks, sectionRange } from "../lib/markdown.ts";
import type { Handoff } from "../types.ts";

/** Call-stack outline, built from the handoffs the skills' own wording names. */
export function Outline() {
  const studio = useStudio();
  const roots = useMemo(
    () =>
      studio.snap.docs.filter(
        (d) => d.kind === "skill" && !d.generated && (studio.handoffs.get(d.key) ?? []).length > 0,
      ),
    [studio],
  );
  const [allOpen, setAllOpen] = useState<number>(0);
  return (
    <div className="outline">
      <p className="muted">
        每個有往下交接的 skill 一棵樹。樹直接從 skill 的原文抽出來：「call the Skill tool with」、「read <code>stations/…</code>」這類寫法。灰字是原文的那一句，右邊的位置點了會跳到原文。
      </p>
      <div className="doc-tools">
        <button className="btn" onClick={() => setAllOpen((n) => Math.abs(n) + 1)}>展開第一層</button>
        <button className="btn" onClick={() => setAllOpen((n) => -(Math.abs(n) + 1))}>全部收合</button>
      </div>
      {roots.map((d, k) => (
        <div key={d.key} className="tree-root">
          <DocNode docKey={d.key} ancestors={[d.key]} defaultOpen={k < 2} signal={allOpen} root />
        </div>
      ))}
    </div>
  );
}

function DocNode({ docKey, section, ancestors, defaultOpen, signal, root }: { docKey: string; section?: string; ancestors: string[]; defaultOpen: boolean; signal: number; root?: boolean }) {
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
      const heading = headingAt(blocks, h.line) ?? "（開頭）";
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
        <div key={g.heading} className="section">
          <div className="section-h">{g.heading}</div>
          {g.items.map((h, k) => <HandoffNode key={`${h.line}-${h.target}-${k}`} h={h} ancestors={ancestors} />)}
        </div>
      ))}
    </div>
  ) : (
    <div className="kids muted small">{section ? `§ ${section} 裡` : "這裡"}沒有再往下交接。</div>
  );

  if (!root) return body;
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="node">
        <span className="tw">▸</span>
        <span className="lbl mono">{doc.title}</span>
        <span className="badge b-entry">{doc.group}</span>
        {!(studio.incoming.get(docKey) ?? []).length && <span className="muted small">沒有其他 skill 呼叫它，從使用者開始</span>}
        <button className="srcbtn" onClick={(e) => { e.preventDefault(); studio.openDoc(docKey); }}>{doc.path}</button>
      </summary>
      {open && body}
    </details>
  );
}

function HandoffNode({ h, ancestors }: { h: Handoff; ancestors: string[] }) {
  const studio = useStudio();
  const [open, setOpen] = useState(false);
  const target = studio.docs.get(h.target);
  const from = studio.docs.get(h.from);
  const cycle = ancestors.includes(h.target);
  const row = (
    <>
      <span className="tw">{cycle ? "↩" : "▸"}</span>
      <span className={`badge b-${h.kind}`}>{KIND_LABEL[h.kind]}</span>
      <span className="lbl mono">{target?.title ?? h.target}{h.section ? ` § ${h.section}` : ""}</span>
      {cycle && <span className="badge b-cycle">迴圈</span>}
      <span className="cond">{h.sentence}</span>
      <button className="srcbtn" onClick={(e) => { e.preventDefault(); studio.openDoc(h.from, h.line); }}>{from?.path.replace(/^skills\//, "")}:{h.line}</button>
    </>
  );
  if (cycle) {
    return (
      <div className="node leaf" title={[...ancestors, h.target].map((a) => studio.docs.get(a)?.title ?? a).join(" → ")}>
        {row}
      </div>
    );
  }
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="node">{row}</summary>
      {open && <DocNode docKey={h.target} section={h.section} ancestors={[...ancestors, h.target]} defaultOpen signal={0} />}
    </details>
  );
}
