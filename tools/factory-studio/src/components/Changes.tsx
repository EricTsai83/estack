import { useMemo } from "react";
import { useStudio } from "../context.ts";
import { diffLines, hunks } from "../lib/diff.ts";
import { handoffKey, KIND_LABEL } from "../lib/handoffs.ts";
import type { Handoff } from "../types.ts";

export function Changes() {
  const studio = useStudio();
  const { snap } = studio;
  const changed = useMemo(() => snap.docs.filter((d) => d.base !== d.text), [snap.docs]);

  if (!snap.baseOk) return <p className="muted">找不到比較基準 <code>{snap.baseRef}</code>。在上方換一個分支或 commit。</p>;
  if (!changed.length) return <p className="muted">所有 skill 都跟 <code>{snap.baseRef}</code> 一樣。</p>;

  const delta = (key: string) => {
    const now = studio.handoffs.get(key) ?? [];
    const before = studio.baseHandoffs.get(key) ?? [];
    const nowKeys = new Set(now.map(handoffKey));
    const beforeKeys = new Set(before.map(handoffKey));
    return { added: now.filter((h) => !beforeKeys.has(handoffKey(h))), removed: before.filter((h) => !nowKeys.has(handoffKey(h))) };
  };
  const totals = changed.reduce((n, d) => { const x = delta(d.key); return n + x.added.length + x.removed.length; }, 0);

  return (
    <div className="changes">
      <p className="muted">
        跟 <code>{snap.baseRef}</code> 相比，{changed.length} 個檔案不同，交接點有 {totals} 處變化。交接點的變化代表 skill 之間的連接改了：新增的要確認對方接得住，移除的要確認沒有人還在等它。
      </p>
      {changed.map((d) => {
        const { added, removed } = delta(d.key);
        const ops = diffLines(d.base ?? "", d.text);
        return (
          <section key={d.key} className="change-card">
            <div className="change-head">
              <span className="mono b">{d.title}</span>
              <span className="path">{d.path}</span>
              {d.base === null && <span className="badge b-new">新檔案</span>}
              <span className="sp" />
              <button className="btn" onClick={() => studio.openDoc(d.key)}>在原文中看</button>
            </div>
            {(added.length > 0 || removed.length > 0) && (
              <div className="hdelta">
                {added.map((h, k) => <DeltaRow key={`a${k}`} h={h} sign="+" />)}
                {removed.map((h, k) => <DeltaRow key={`r${k}`} h={h} sign="−" />)}
              </div>
            )}
            <div className="diff">
              {hunks(ops).map((hunk, k) => (
                <div key={k} className="hunk">
                  {hunk.map((op, j) => (
                    <div key={j} className={`dl ${op.type}`}>
                      <span className="ln">{op.type === "add" ? "" : op.oldLine}</span>
                      <span className="ln">{op.type === "del" ? "" : op.newLine}</span>
                      <span className="sg">{op.type === "add" ? "+" : op.type === "del" ? "−" : " "}</span>
                      <span className="tx">{op.text || " "}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function DeltaRow({ h, sign }: { h: Handoff; sign: "+" | "−" }) {
  const studio = useStudio();
  const target = studio.docs.get(h.target);
  return (
    <div className={`delta ${sign === "+" ? "add" : "del"}`}>
      <span className="sg">{sign}</span>
      <span className={`badge b-${h.kind}`}>{KIND_LABEL[h.kind]}</span>
      <span className="mono">{target?.title ?? h.target}{h.section ? ` § ${h.section}` : ""}</span>
      <span className="cond">第 {h.line} 行：{h.sentence}</span>
    </div>
  );
}
