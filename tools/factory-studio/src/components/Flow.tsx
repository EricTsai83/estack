import { useState } from "react";
import { useStudio } from "../context.ts";

const LANE_CLASS = ["lane-you", "lane-entry", "lane-factory", "lane-station", "lane-exit"];

export function Flow({ onIssue }: { onIssue: (id: number) => void }) {
  const studio = useStudio();
  const { lanes, scenarios } = studio.snap;
  const [pick, setPick] = useState(0);
  if (!scenarios.length) return <p className="muted">tools/factory-studio/review/scenarios.json 裡還沒有情境。</p>;
  const s = scenarios[Math.min(pick, scenarios.length - 1)];
  const L = lanes.length;
  let prev: number | null = null;
  return (
    <div className="flow">
      <p className="muted">
        一個情境一張表，由上往下是時間順序。卡片在哪一欄，那一步就由哪一層負責；橫線是交接的路徑。點有出處的卡片會跳到原文。情境是手寫的，放在 <code>review/scenarios.json</code>，skill 改了要記得一起更新。
      </p>
      <div className="pills" role="tablist">
        {scenarios.map((x, i) => (
          <button key={x.id} role="tab" aria-selected={i === pick} onClick={() => setPick(i)}>{x.label}</button>
        ))}
      </div>
      <p className="scenario-intro">{s.intro}</p>
      <div className="lanes-scroll">
        <div className="lanes" style={{ ["--lanes" as string]: L }}>
          <div className="lrow lhead">
            {lanes.map((l, i) => <div key={l} className={LANE_CLASS[i]}>{l}</div>)}
          </div>
          {s.rows.map((r, idx) => {
            const cells = [];
            for (let c = 0; c < L; c++) {
              let cls = "lcell";
              if (prev !== null && prev !== r.lane) {
                const lo = Math.min(prev, r.lane);
                const hi = Math.max(prev, r.lane);
                if (c > lo && c < hi) cls += " hl";
                else if (c === prev) cls += prev > r.lane ? " hl-l" : " hl-r";
                else if (c === r.lane) cls += r.lane > prev ? " hl-l" : " hl-r";
              }
              cells.push(
                c === r.lane ? (
                  <div key={c} className={`${cls} ${LANE_CLASS[c]}`}>
                    <div
                      className={`lcard ${r.flag ?? ""} ${r.doc ? "clickable" : ""}`}
                      onClick={r.doc ? () => studio.openDoc(r.doc!) : undefined}
                      role={r.doc ? "button" : undefined}
                      tabIndex={r.doc ? 0 : undefined}
                    >
                      {r.who && <span className="who">{r.who}</span>}
                      {r.text}
                      {r.issue && (
                        <button className={`ipill ${studio.snap.issues.find((i) => i.id === r.issue)?.sev ?? "low"}`} onClick={(e) => { e.stopPropagation(); onIssue(r.issue!); }}>
                          #{r.issue}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div key={c} className={cls} />
                ),
              );
            }
            prev = r.lane;
            return <div key={idx} className="lrow">{cells}</div>;
          })}
        </div>
      </div>
    </div>
  );
}
