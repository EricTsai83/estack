export type Action = "on" | "off" | "fix" | "local" | "pr" | "once" | "all" | "stop" | "hold" | "ask" | "new";
export type Thread = { factory: boolean; ship: boolean };
export const ordinary: Thread = { factory: false, ship: false };

// Each work example is a separate task. Overrides affect its route, never the next task.
export function simulate(thread: Thread, action: Action) {
  const next = { ...thread };
  if (action === "on") next.factory = true;
  if (action === "all") next.ship = true;
  if (action === "stop") next.ship = false;
  if (action === "off" || action === "new") Object.assign(next, ordinary);
  const defaultRoute = next.ship ? "ship" : next.factory ? "pr" : "ordinary";
  const route = action === "fix" ? defaultRoute
    : action === "ask" ? "answer"
    : action === "once" ? "ship"
    : action === "local" || action === "pr" || action === "hold" ? action : "setting";
  return { next, route, defaultRoute } as const;
}

export function isExplicit(text: string) {
  return /^disable-model-invocation:\s*true\s*$/m.test(text.split(/\r?\n---\r?\n/)[0]);
}

type Hint = [example: string, limit: string];
export const hints: Record<string, Hint> = {
  factory: ["開啟 Factory Mode，幫我修正重複扣款。", "同一段對話持續有效。驗證後預設開 PR，合併另行授權。"],
  ship: ["這次幫我 Ship，檢查通過後合併。", "預設只限本次。高風險、審查未完或 CI 未通過都要停下。"],
  architect: ["比較兩種 API 簽名，先別寫程式。", "提出兩案與建議。只要設計時，停在建議。"],
  "diagnose-locally": ["在本機重現並修好折扣消失的問題。", "只問原因就停在診斷。修正留在本機，除非另有授權。"],
  prototype: ["做兩版結帳畫面讓我挑。", "提供可比較的原型，不直接修改正式版本。"],
  statechart: ["畫出付款與取消的狀態圖，檢查同時發生的情況。", "驗證模型內的規則，不能保證實作完全符合模型。"],
  "catch-up": ["回顧上次決定，確認主線是否已解決。", "查進度不會接續工作，需明確要求繼續。"],
  explain: ["帶我看折扣如何計算。", "解釋程式與歷史，保留原始碼不變。"],
  "prove-it": ["驗證修正，列出還沒測到的地方。", "獨立使用時交付證據，不會提交或開 PR。"],
  "estack-guide": ["我要審查設計，該用哪個技能？", "推薦用法，等你下指令才開始工作。"],
  council: ["請各模型獨立審查這份設計並評分。", "會使用多個模型，需有對應的供應商與額度。"],
  interrogate: ["請審查者找出可以重現的失敗。", "使用獨立工作目錄，只回報已驗證的問題。"],
  "review-loop": ["請另一個模型審查，修好後交回複查。", "可能修改程式並進行多輪審查。"],
  eval: ["先列出觸發評測的範圍與次數。", "開發用技能。先看計畫，實跑會用模型額度。"],
  "file-pr": ["把這個分支開成 PR。", "開啟或更新 PR，不自動追蹤或合併。"],
  "babysit-pr": ["幫我追蹤這支 PR 的 CI 和審查，先別合併。", "會持續監控及處理問題，合併需要另外授權。"],
  "setup-pr": ["安裝 PR 模板和 CI 檢查。", "會寫入專案的 GitHub 設定檔。"],
  "leaving-pr-comments": ["先草擬這則 PR 回覆。", "草稿不會送出，發佈留言需要明確授權。"],
  "to-html": ["把這段說明整理成可分享的 HTML。", "需要點名使用，產出獨立文章。"],
};
