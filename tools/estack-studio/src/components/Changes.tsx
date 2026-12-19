import { useMemo } from "react";
import { useStudio } from "../context.ts";
import { diffLines, hunks, type DiffOp } from "../lib/diff.ts";
import { diffHandoffs, kindLabel } from "../lib/handoffs.ts";
import { plural } from "../lib/i18n.ts";
import { parseBlocks, unitsOf } from "../lib/markdown.ts";
import type { Handoff } from "../types.ts";

export function Changes() {
  const studio = useStudio();
  const { snap } = studio;
  const changed = useMemo(() => snap.docs.filter((d) => d.base !== d.text), [snap.docs]);

  if (!snap.baseOk || !changed.length)
    return (
      <div className="changes">
        <h1 className="sr-only">Changes</h1>
        {!snap.baseOk ? (
          <p className="muted">
            {"Comparison base "}
            <code>{snap.baseRef}</code>
            {" not found. Pick another branch or commit above."}
          </p>
        ) : (
          <p className="muted">
            {"Every skill matches "}
            <code>{snap.baseRef}</code>
            .
          </p>
        )}
      </div>
    );

  const deltas = new Map(changed.map((d) => [d.key, diffHandoffs(studio.baseHandoffs.get(d.key) ?? [], studio.handoffs.get(d.key) ?? [])]));
  let added = 0;
  let removed = 0;
  let reworded = 0;
  for (const x of deltas.values()) {
    added += x.added.length;
    removed += x.removed.length;
    reworded += x.reworded.length;
  }
  const summary = `${plural(changed.length, "file differs", "files differ")}; handoffs: ${added + removed === 0 ? "none added or removed" : `${added} added, ${removed} removed`}${reworded ? `, ${reworded} with changed conditions or wording` : ""}. For an added handoff, check the other side can take it; for a removed one, that nobody still waits on it; for a changed condition, that both sides say the same thing. Click a new line number to jump to that line in the source.`;

  return (
    <div className="changes">
      <h1 className="sr-only">Changes</h1>
      <p className="muted">
        {"Compared with "}
        <code>{snap.baseRef}</code>
        {", "}
        {summary}
      </p>
      {changed.map((d) => {
        const delta = deltas.get(d.key)!;
        const ops = diffLines(d.base ?? "", d.text);
        // Lines that belong to a rendered passage; a blank line or a fence has nowhere to land in Source.
        const shown = new Set(unitsOf(parseBlocks(d.text)).flatMap((u) => Array.from({ length: u.end - u.start + 1 }, (_, i) => u.start + i)));
        const firstNew = ops.find((o) => o.type === "add" && shown.has(o.newLine!))?.newLine;
        return (
          <section key={d.key} className="change-card">
            <div className="change-head">
              <h2 className="change-title">{d.title}</h2>
              <span className="path">{d.path}</span>
              {d.base === null && <span className="badge b-new">New file</span>}
              <span className="sp" />
              <button className="btn" onClick={() => studio.openDoc(d.key, firstNew)}>
                See the first change in the source
              </button>
            </div>
            {(delta.added.length > 0 || delta.removed.length > 0 || delta.reworded.length > 0) && (
              <div className="hdelta">
                {delta.added.map((h, k) => (
                  <DeltaRow key={`a${k}`} h={h} sign="+" />
                ))}
                {delta.removed.map((h, k) => (
                  <DeltaRow key={`r${k}`} h={h} sign="−" />
                ))}
                {delta.reworded.map((x, k) => (
                  <DeltaRow key={`w${k}`} h={x.after} before={x.before} sign="~" />
                ))}
              </div>
            )}
            <div className="diff">
              {hunks(ops).map((hunk, k, all) => (
                <div key={k} className="hunk">
                  {k > 0 && <Gap before={all[k - 1]} after={hunk} />}
                  {hunk.map((op, j) => (
                    <div key={j} className={`dl ${op.type}`}>
                      <span className="ln">{op.type === "add" ? "" : op.oldLine}</span>
                      {op.type === "del" || !shown.has(op.newLine!) ? (
                        <span className="ln">{op.type === "del" ? "" : op.newLine}</span>
                      ) : (
                        <button className="ln lnbtn" onClick={() => studio.openDoc(d.key, op.newLine)} title="See this line in the source">
                          {op.newLine}
                        </button>
                      )}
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

function DeltaRow({ h, sign, before }: { h: Handoff; sign: "+" | "−" | "~"; before?: Handoff }) {
  const studio = useStudio();
  const target = studio.docs.get(h.target);
  const cls = sign === "+" ? "add" : sign === "−" ? "del" : "mod";
  return (
    <div className={`delta ${cls}`}>
      <span className="sg" aria-label={sign === "+" ? "added" : sign === "−" ? "removed" : "reworded"}>
        {sign}
      </span>
      <span className={`badge b-${h.kind}`}>{kindLabel(h.kind)}</span>
      <span className="b">
        {target?.title ?? h.target}
        {h.section ? ` § ${h.section}` : ""}
      </span>
      {sign === "~" && <span className="muted small">condition or wording changed</span>}
      {before && (
        <span className="cond was">
          {`Was line ${before.line}: `}
          {before.sentence}
        </span>
      )}
      <span className="cond">
        {sign === "~" ? `Now line ${h.line}: ` : `Line ${h.line}: `}
        {h.sentence}
      </span>
    </div>
  );
}

/** The unchanged lines between two hunks, named so the jump in line numbers reads as a gap, not a glitch. */
function Gap({ before, after }: { before: DiffOp[]; after: DiffOp[] }) {
  const last = [...before].reverse().find((o) => o.newLine)?.newLine;
  const first = after.find((o) => o.newLine)?.newLine;
  if (!last || !first || first - last < 2) return null;
  const range = first - 1 > last + 1 ? `${last + 1}–${first - 1}` : `${last + 1}`;
  return <div className="gap muted">⋯ {first - 1 > last + 1 ? `lines ${range} unchanged` : `line ${range} unchanged`}</div>;
}
