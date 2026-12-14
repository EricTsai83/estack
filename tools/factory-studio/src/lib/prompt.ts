import type { Annotation, DocEntry, EvalCase, Handoff } from "../types.ts";
import { KIND_LABEL } from "./handoffs.ts";
import { locate, parseBlocks, unitsOf } from "./markdown.ts";

interface PromptInput {
  annotations: Annotation[];
  docs: Map<string, DocEntry>;
  handoffs: Map<string, Handoff[]>;
  evals: EvalCase[];
}

const skillName = (key: string) => key.replace(/^station:/, "");

function targetLabel(h: Handoff, docs: Map<string, DocEntry>): string {
  const d = docs.get(h.target);
  return `${KIND_LABEL[h.kind]} \`${d?.title ?? h.target}\`${h.section ? ` § ${h.section}` : ""}`;
}

export function buildPrompt({ annotations, docs, handoffs, evals }: PromptInput): string {
  const date = new Date().toLocaleString("zh-TW", { hour12: false });
  const touched = new Set<string>();
  const out: string[] = [
    `# Factory Studio 修改請求（${date}）`,
    "",
    "請依下面每一則評論修改 estack 的 skill。",
    "",
    "- 只改評論指到的地方，做到評論要的最小修改；寫法遵守 `skills/write-skill/SKILL.md`。",
    "- 每則評論都附上它碰到的交接點。改完要確認上下游的 skill 仍然說同一件事，必要時一起改。",
    "- 改到 `skills/factory/stations/` 底下的檔案時，執行 `python3 scripts/sync-stations.py` 同步獨立的 station skill。",
    "- 完成後執行 `git diff --check` 和 `python3 scripts/sync-stations.py --check`。",
    "- 不要 commit。最後逐則說明怎麼處理（或為什麼不處理），並列出建議要跑的 eval case。",
    "",
  ];

  annotations.forEach((a, k) => {
    const doc = docs.get(a.doc);
    if (!doc) return;
    touched.add(a.doc);
    const unit = locate(unitsOf(parseBlocks(doc.text)), a.quote);
    const where = unit ? `${doc.path}:${unit.start}` : `${doc.path}（引用的原文已經找不到，可能已經改過）`;
    out.push(`## ${k + 1}. ${where}`, "");
    out.push(...a.quote.split("\n").map((l) => `> ${l}`), "");
    if (unit && unit.raw.replace(/\s+/g, " ").trim() !== a.quote.trim()) {
      out.push("原始 Markdown：", "", "```md", unit.raw, "```", "");
    }
    out.push(`評論：${a.comment.trim() || "（沒有寫評論，請依引用內容判斷）"}`, "");

    const outgoing = unit ? (handoffs.get(a.doc) ?? []).filter((h) => h.line <= unit.end && h.endLine >= unit.start) : [];
    const incoming: Handoff[] = [];
    for (const list of handoffs.values()) for (const h of list) if (h.target === a.doc) incoming.push(h);
    if (outgoing.length || incoming.length) {
      out.push("碰到的交接點：");
      for (const h of outgoing) {
        out.push(`- 往下：這段${targetLabel(h, docs)}：「${h.sentence}」`);
        touched.add(h.target);
      }
      for (const h of incoming) {
        const from = docs.get(h.from);
        out.push(`- 從上游：${from?.path ?? h.from}:${h.line}（${KIND_LABEL[h.kind]}${h.section ? `，指到 § ${h.section}` : ""}）：「${h.sentence}」`);
      }
      out.push("");
    }
  });

  const names = new Set([...touched].map(skillName));
  const cases = evals.filter((e) => e.tags.some((t) => names.has(t)) || e.tags.includes("all"));
  if (cases.length) {
    out.push("## 可能受影響的 eval case", "");
    for (const e of cases) out.push(`- \`${e.name}\`：${e.description}`);
    out.push("");
  }
  return out.join("\n");
}
