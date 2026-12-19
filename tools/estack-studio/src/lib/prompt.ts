import type { Annotation, DocEntry, EvalCase, Handoff } from "../types.ts";
import { kindLabel } from "./handoffs.ts";
import { locale, tr } from "./i18n.ts";
import { locate, parseBlocks, sectionRange, unitsOf, type Hit } from "./markdown.ts";

interface PromptInput {
  annotations: Annotation[];
  docs: Map<string, DocEntry>;
  handoffs: Map<string, Handoff[]>;
  evals: EvalCase[];
  /** Set for a static snapshot: the commit its notes were written against, since the reader's checkout may be elsewhere. */
  source?: { commit: string; repoUrl: string | null };
}

const skillName = (key: string) => key.replace(/^station:/, "");

function targetLabel(h: Handoff, docs: Map<string, DocEntry>): string {
  const d = docs.get(h.target);
  return `${kindLabel(h.kind)} \`${d?.title ?? h.target}\`${h.section ? ` § ${h.section}` : ""}`;
}

function upstreamLine(h: Handoff, docs: Map<string, DocEntry>): string {
  const from = docs.get(h.from);
  return tr(
    `- ${from?.path ?? h.from}:${h.line}（${kindLabel(h.kind)}${h.section ? `，指到 § ${h.section}` : ""}）：「${h.sentence}」`,
    `- ${from?.path ?? h.from}:${h.line} (${kindLabel(h.kind)}${h.section ? `, pointing at § ${h.section}` : ""}): "${h.sentence}"`,
  );
}

/** Where a note points now: its lines, or null when the quoted text is no longer in the file. */
export function resolveNote(a: Annotation, docs: Map<string, DocEntry>): Hit | null {
  const doc = docs.get(a.doc);
  return doc ? locate(unitsOf(parseBlocks(doc.text)), a.quote, a.line) : null;
}

/** A draft in the shape of a note, for checking it against the files before it is saved. */
export function draftNote(d: { doc: string; quote: string; line: number; endLine: number; text: string }): Annotation {
  return { id: "draft", doc: d.doc, quote: d.quote, line: d.line, endLine: d.endLine, comment: d.text, createdAt: "" };
}

/** Notes in reading order: by file, then by line; notes about the whole design come last. */
export function readingOrder(docs: Map<string, DocEntry>) {
  const lineOf = (a: Annotation) => resolveNote(a, docs)?.start ?? a.line ?? 0;
  return (a: Annotation, b: Annotation) =>
    a.doc === "" || b.doc === "" ? Number(a.doc === "") - Number(b.doc === "") : a.doc.localeCompare(b.doc) || lineOf(a) - lineOf(b);
}

/** Notes that go into a prompt: ones with something to say, about the whole design or about text still in the file. */
export function promptable(annotations: Annotation[], docs: Map<string, DocEntry>): Annotation[] {
  return annotations.filter((a) => a.comment.trim() && (a.doc === "" || resolveNote(a, docs)));
}

export function buildPrompt({ annotations, docs, handoffs, evals, source }: PromptInput): string {
  // The prompt is written in the interface language; quotes from the skills stay as they are.
  const date = new Date().toLocaleString(locale(), { hour12: false });
  const touched = new Set<string>();
  const notes = promptable(annotations, docs).sort(readingOrder(docs));
  const out: string[] = [
    tr(`# estack Studio 修改請求（${date}）`, `# estack Studio change request (${date})`),
    "",
    tr("請依下面每一則評論修改 estack 的 skill。", "Change the estack skills as each note below asks."),
    "",
    ...(source
      ? [
          tr(
            `- 這些評論寫在 ${source.repoUrl ? `${source.repoUrl} 的 ` : ""}commit \`${source.commit.slice(0, 7)}\` 的快照上。你的 checkout 不在這個 commit 時，先確認每則引用的原文還在；已經不在的，說明後跳過。`,
            `- These notes were written on a snapshot of ${source.repoUrl ? `${source.repoUrl} at ` : ""}commit \`${source.commit.slice(0, 7)}\`. If your checkout is not at that commit, first check that each quoted passage is still there; skip any that is gone, and say so.`,
          ),
        ]
      : []),
    tr(
      "- 只改評論指到的地方，做到評論要的最小修改；寫法遵守 `skills/write-skill/SKILL.md`。",
      "- Change only what each note points at, the smallest change that does what it asks; follow `skills/write-skill/SKILL.md` for wording.",
    ),
    tr(
      "- 每則評論都附上它碰到的交接點。改完要確認上下游的 skill 仍然說同一件事，必要時一起改。",
      "- Each note lists the handoffs it touches. After the change, check that the skills upstream and downstream still say the same thing, and change them too if needed.",
    ),
    tr(
      "- 改到 `skills/factory/stations/` 底下的檔案時，執行 `python3 scripts/sync-stations.py` 同步獨立的 station skill。",
      "- When a file under `skills/factory/stations/` changes, run `python3 scripts/sync-stations.py` to update the standalone station skills.",
    ),
    tr(
      "- 完成後執行 `git diff --check` 和 `python3 scripts/sync-stations.py --check`。",
      "- When done, run `git diff --check` and `python3 scripts/sync-stations.py --check`.",
    ),
    tr(
      "- 不要 commit。最後逐則說明怎麼處理（或為什麼不處理），並列出建議要跑的 eval case。",
      "- Do not commit. Finish by saying, note by note, what you did (or why not), and list the eval cases worth running.",
    ),
    "",
  ];

  const incomingOf = (doc: string) => {
    const list: Handoff[] = [];
    for (const l of handoffs.values()) for (const h of l) if (h.target === doc) list.push(h);
    return list;
  };

  notes.forEach((a, k) => {
    if (a.doc === "") {
      out.push(tr(`## ${k + 1}. 整體（不限某一段）`, `## ${k + 1}. General (not one passage)`), "", tr("評論：", "Note: ") + a.comment.trim(), "");
      return;
    }
    const doc = docs.get(a.doc)!;
    const hit = resolveNote(a, docs)!;
    touched.add(a.doc);
    out.push(`## ${k + 1}. ${doc.path}:${hit.start}${hit.end > hit.start ? `–${hit.end}` : ""}`, "");
    out.push(...a.quote.split("\n").map((l) => `> ${l}`), "");
    if (hit.raw.replace(/\s+/g, " ").trim() !== a.quote.trim()) out.push(tr("原始 Markdown：", "Markdown source:"), "", "```md", hit.raw, "```", "");
    if (doc.generated) {
      out.push(
        tr(
          `注意：\`${doc.path}\` 是 \`scripts/sync-stations.py\` 產生的檔案，這段只在產生的檔案裡。要改它，改 \`scripts/sync-stations.py\`，再重新產生。`,
          `Note: \`${doc.path}\` is generated by \`scripts/sync-stations.py\`, and this passage exists only in the generated file. To change it, change \`scripts/sync-stations.py\` and generate again.`,
        ),
        "",
      );
    }
    out.push(tr("評論：", "Note: ") + a.comment.trim(), "");

    const blocks = parseBlocks(doc.text);
    const outgoing = (handoffs.get(a.doc) ?? []).filter((h) => h.line <= hit.end && h.endLine >= hit.start);
    // A caller that points at one section matters only for notes inside that section.
    const incoming = incomingOf(a.doc).filter((h) => {
      if (!h.section) return false;
      const r = sectionRange(blocks, h.section);
      return r !== null && hit.start >= r[0] && hit.start <= r[1];
    });
    if (outgoing.length || incoming.length) {
      out.push(tr("碰到的交接點：", "Handoffs it touches:"));
      for (const h of outgoing) {
        out.push(tr(`- 往下：這段${targetLabel(h, docs)}：「${h.sentence}」`, `- Downstream: this passage ${targetLabel(h, docs)}: "${h.sentence}"`));
        touched.add(h.target);
      }
      for (const h of incoming) out.push(upstreamLine(h, docs).replace(/^- /, tr("- 從上游：", "- From upstream: ")));
      out.push("");
    }
  });

  // Callers of a whole file, listed once per file instead of under every note.
  const callers = [...touched]
    .filter((d) => notes.some((a) => a.doc === d))
    .map((d) => [d, incomingOf(d).filter((h) => !h.section)] as const)
    .filter(([, list]) => list.length);
  if (callers.length) {
    out.push(
      tr("## 呼叫這些檔案的上游", "## Upstream callers of these files"),
      "",
      tr("改了上面的檔案，要確認這些地方仍然接得上：", "After changing the files above, check these places still connect:"),
      "",
    );
    for (const [d, list] of callers) {
      out.push(`\`${docs.get(d)?.path ?? d}\`${tr("：", ":")}`, ...list.map((h) => upstreamLine(h, docs)), "");
    }
  }

  const names = new Set([...touched].map(skillName));
  // A note about the whole design can touch any case, so it asks for all of them.
  const general = notes.some((a) => a.doc === "");
  const cases = general ? evals : evals.filter((e) => e.tags.some((t) => names.has(t)) || e.tags.includes("all"));
  if (cases.length) {
    out.push(tr("## 可能受影響的 eval case", "## Eval cases that may be affected"), "");
    if (general) out.push(tr("含整體評論：建議跑全部 eval。", "Includes a general note: run every eval."), "");
    for (const e of cases) out.push(`- \`${e.name}\`${tr("：", ": ")}${e.description}`);
    out.push("");
  }
  return out.join("\n");
}
