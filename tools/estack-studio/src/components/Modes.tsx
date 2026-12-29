import { useState } from "react";
import { ArrowRight, ArrowUpRight, Check, Copy, RotateCcw } from "lucide-react";
import { useStudio } from "../context.ts";
import { hints, isExplicit, ordinary, simulate, type Action } from "../lib/modes.ts";
import type { DocEntry } from "../types.ts";
import "./modes.css";

const actions: [Action, string, string][] = [
  ["on", "開啟 Factory", "$factory 開啟 Factory Mode，套用到這段對話。"],
  ["fix", "修一個 Bug", "幫我修好結帳重複扣款的問題。"],
  ["once", "這次 Ship", "$ship 這次修好後幫我 Ship，符合條件就合併。"],
  ["all", "整段對話 Ship", "$ship 這段對話之後的修改都幫我 Ship。"],
  ["local", "只留本機", "這次修正只留在本機，不要提交。"],
  ["pr", "只開 PR", "這次修好後只開 PR，先不要合併。"],
  ["hold", "交給我合併", "$ship 這次顧到 CI 和審查通過，合併留給我。"],
  ["ask", "只問問題", "解釋剛才的修正，先別動程式。"],
  ["stop", "取消自動 Ship", "取消這段對話的自動 Ship。"],
  ["off", "關閉 Factory", "關閉 Factory Mode，撤銷交付授權。"],
  ["new", "新對話", "從一般模式開始，未授權交付。"],
];

const routes = {
  ordinary: ["一般模式", "自行選擇技能", "依需求修改", "未授權開 PR"],
  local: ["Local", "修改", "驗證", "留在本機"],
  pr: ["PR", "修改與驗證", "開啟或更新 PR", "由你合併"],
  hold: ["Ship · 不合併", "驗證與審查", "PR 與 CI", "由你合併"],
  ship: ["Ship", "驗證與審查", "PR 與 CI", "符合條件才合併"],
  answer: ["問答", "閱讀脈絡", "回答問題", "保留模式"],
  setting: ["設定", "確認選擇", "等待下一個任務"],
};

function Example({ text }: { text: string }) {
  const [copied, set] = useState(false);
  return <div className="mode-example"><span>{text}</span>
    <button type="button" title="複製範例" aria-label={copied ? "已複製" : "複製範例"} onClick={async () => {
      try { await navigator.clipboard.writeText(text); set(true); setTimeout(() => set(false), 1600); }
      catch { window.prompt("複製範例", text); }
    }}>{copied ? <Check size={16} /> : <Copy size={16} />}</button>
  </div>;
}

export function Usage({ doc }: { doc: DocEntry }) {
  const hint = hints[doc.key];
  if (!hint) return null;
  const manual = isExplicit(doc.text);
  return <div className="usage" lang="zh-Hant">
    <div><strong data-manual={manual}>{manual ? "明確指定" : "可自動選用"}</strong> {hint[1]} <a href="#/modes">模式與交付 ↗</a></div>
    <Example key={doc.key} text={(manual ? "$" + doc.key + " " : "") + hint[0]} />
  </div>;
}

export function Modes() {
  const studio = useStudio();
  const [state, set] = useState(() => ({ ...simulate(ordinary, "fix"), action: "fix" as Action }));
  const { next, action, route, defaultRoute } = state;
  const example = actions.find(a => a[0] === action)![2];
  const skills = studio.snap.docs.filter(d => d.kind === "skill");
  return <section className="modes" lang="zh-Hant">
    <h1>工作模式與交付</h1>
    <p>先選「開啟 Factory」，再試「這次 Ship」。比較本次交付的終點與下一項修改的預設值。</p>
    <div className="mode-lab">
      <header><strong>對話模擬</strong><span>僅供預覽，不會操作 Agent 或 GitHub</span></header>
      {["對話設定", "試一項任務"].map((label, index) =>
        <div className="mode-actions" key={label} role="group" aria-label={label}>
          <strong>{label}</strong>
          {actions.filter(([id]) => (simulate(ordinary, id).route === "setting") === (index === 0)).map(([id, text]) =>
            <button key={id} aria-pressed={id === action} onClick={() => set({ ...simulate(next, id), action: id })}>
              {id === "new" && <RotateCcw size={13} />} {text}
            </button>)}
        </div>)}
      <div aria-live="polite" aria-atomic="true">
        {action === "new" ? <p>{example}</p> :
          <Example key={action} text={example} />}
        <div className="mode-track">
          {routes[route].map((step, index) => <div key={step}>{index > 0 && <ArrowRight size={17} />}<span>{step}</span></div>)}
        </div>
        <div className="mode-next">
          <span>目前模式 <b>{next.factory ? "Factory ON" : "一般模式"}</b></span>
          <span>下一項修改 <b>{defaultRoute === "ship" ? "Ship · 整段對話" : defaultRoute === "pr" ? "PR · 由你合併" : "依需求處理"}</b></span>
        </div>
      </div>
    </div>
    <h2>Factory 會怎麼選路線？</h2>
    <p>開啟後，每項修改會先說明選擇的 Playbook 和驗證方法。點選一條路線閱讀實際步驟。</p>
    <div className="mode-books">
      {[
        ["bug-fix", "修正錯誤", "重現 → 找原因 → 驗證修正"],
        ["feature", "新增功能", "確認目標 → 設計 → 實作"],
        ["refactor", "重構", "記錄原行為 → 重構 → 比對"],
        ["experiment", "實驗", "建立基準 → 比較 → 只回報"],
      ].map(([id, title, steps]) => <button key={id} onClick={() => studio.openDoc("playbook:" + id)}>
        <b>{title} <ArrowUpRight size={14} /></b><span>{steps}</span>
      </button>)}
    </div>
    <h2>哪些決定會保留？</h2>
    <dl className="mode-rules">
      <dt>同一段對話</dt><dd>Factory 開啟後持續到關閉。完成 PR、提問或換任務都不會退出。關閉時一併撤銷交付授權。新對話或分支對話從一般模式開始。</dd>
      <dt>單次任務</dt><dd>只留本機、只開 PR、這次 Ship 都只影響當前任務。只有明說「整段對話」才會自動 Ship。單獨使用 Ship 只會在必要時借用 Factory 的實作步驟，不會開啟持續模式。</dd>
      <dt>交付限制</dt><dd>實驗停在報告。Factory 修改儲存格式、公開 API 或傳輸格式前會等你選方案。Ship 仍需通過驗證、CI 和審查，遇到高風險或只能憑喜好決定時會停下。合併授權不含主動部署。</dd>
      <dt>切換模型或壓縮後</dt><dd>模式靠對話指示維持。無法核對原授權時，回到一般模式，重新確認後才交付。網站顯示的是設計規則，無法讀取你的即時狀態。</dd>
    </dl>
    <h2>怎麼啟動每個 Skill？</h2>
    <p>一般模式沒有固定的交付流程。點名稱查看可複製的範例和限制。Codex 可用 <code>$factory</code>，支援斜線選單的工具請選 <code>/factory</code>。純文字辨識取決於工具。</p>
    <div className="mode-catalog">{[false, true].map(manual => {
      const group = skills.filter(d => isExplicit(d.text) === manual);
      return <section key={String(manual)}><strong data-manual={manual}>{manual ? "明確指定" : "可自動選用"} · {group.length}</strong>
        <p>{manual ? "由你指定，或由已獲授權的流程按需讀取。提到名稱不代表同意執行。" : "直接描述需求即可。若反覆漏選，才考慮在 AGENTS.md 補一句針對該技能的提示。"}</p>
        {group.map(d => <button key={d.key} onClick={() => studio.openDoc(d.key)}><b>{d.title}</b><span>{hints[d.key]?.[1]}</span><ArrowUpRight size={15} /></button>)}
      </section>;
    })}</div>
  </section>;
}
