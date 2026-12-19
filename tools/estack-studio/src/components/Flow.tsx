import { useState } from "react";
import { useStudio } from "../context.ts";
import { pick as text } from "../lib/i18n.ts";
import type { ScenarioRow } from "../types.ts";

const LANE_CLASS = ["lane-you", "lane-entry", "lane-factory", "lane-station", "lane-exit"];

function pickStored(): number {
  try {
    return Number(localStorage.getItem("fs-scenario") ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function Flow({ onIssue }: { onIssue: (id: number) => void }) {
  const studio = useStudio();
  const { lanes, scenarios } = studio.snap;
  const [pick, setPickState] = useState(pickStored);
  const setPick = (i: number) => {
    setPickState(i);
    try {
      localStorage.setItem("fs-scenario", String(i));
    } catch {
      /* storage unavailable */
    }
  };
  if (!scenarios.length) return <p className="muted">No scenarios yet in tools/estack-studio/review/scenarios.json.</p>;
  const s = scenarios[Math.min(pick, scenarios.length - 1)];
  const L = lanes.length;
  let prev: number | null = null;

  const card = (r: ScenarioRow) => {
    const body = (
      <>
        {r.who && <span className="who">{text(r.who)}</span>}
        <span>{text(r.text)}</span>
      </>
    );
    const issue = r.issue && (
      <button
        className={`ipill ${studio.snap.issues.find((i) => i.id === r.issue)?.sev ?? "low"}`}
        title={text(studio.snap.issues.find((i) => i.id === r.issue)?.title)}
        aria-label={`Review #${r.issue}: ${text(studio.snap.issues.find((i) => i.id === r.issue)?.title)}`}
        onClick={() => onIssue(r.issue!)}
      >
        #{r.issue}
      </button>
    );
    return (
      <div className={`lcard ${r.flag ?? ""}`}>
        {r.doc ? (
          <button className="lsrc" onClick={() => studio.openDoc(r.doc!, r.quote ? studio.lineOf(r.doc!, r.quote) : undefined)}>
            {body}
            <span className="go" aria-hidden>
              ↗
            </span>
          </button>
        ) : (
          <div className="lsrc static">{body}</div>
        )}
        {issue}
      </div>
    );
  };

  return (
    <div className="flow">
      <h1 className="sr-only">Scenarios</h1>
      <p className="muted">
        One table per scenario, read top to bottom in time order. A card's column is the layer that owns that step; arrows show which way
        the handoff goes. Cards with ↗ jump to that passage in the source. Scenarios are written by hand in{" "}
        <code>review/scenarios.json</code>; update them when a skill changes.
      </p>
      <div className="pills" role="group" aria-label="Scenarios">
        {scenarios.map((x, i) => (
          <button key={x.id} aria-pressed={i === pick} onClick={() => setPick(i)}>
            {text(x.label)}
          </button>
        ))}
      </div>
      <p className="scenario-intro">{text(s.intro)}</p>
      <div className="lanes-scroll">
        <div className="lanes" style={{ ["--lanes" as string]: L }} role="table" aria-label={text(s.label)}>
          <div className="lrow lhead" role="row">
            {lanes.map((l, i) => (
              <div key={i} className={LANE_CLASS[i]} role="columnheader">
                {text(l)}
              </div>
            ))}
          </div>
          {s.rows.map((r, idx) => {
            const cells = [];
            const from = prev;
            for (let c = 0; c < L; c++) {
              let cls = "lcell";
              if (from !== null && from !== r.lane) {
                const lo = Math.min(from, r.lane);
                const hi = Math.max(from, r.lane);
                if (c > lo && c < hi) cls += " hl";
                else if (c === from) cls += from > r.lane ? " hl-l" : " hl-r";
                else if (c === r.lane) cls += ` ${r.lane > from ? "hl-l" : "hl-r"} tgt`;
              } else if (from !== null && c === r.lane) cls += " same tgt";
              cells.push(
                <div key={c} className={`${cls} ${LANE_CLASS[r.lane]}-line ${c === r.lane ? LANE_CLASS[c] : ""}`} role="cell">
                  {c === r.lane && card(r)}
                </div>,
              );
            }
            prev = r.lane;
            return (
              <div key={idx} className="lrow" role="row">
                {cells}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
