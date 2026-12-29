import type { Annotation, DocEntry, EvalCase, Handoff } from "../types.ts";
import { kindLabel } from "./handoffs.ts";
import { locate, parseBlocks, sectionRange, unitsOf, type Hit } from "./markdown.ts";

interface PromptInput {
  annotations: Annotation[];
  docs: Map<string, DocEntry>;
  handoffs: Map<string, Handoff[]>;
  evals: EvalCase[];
  /** Set for a static snapshot: the commit its notes were written against, since the reader's checkout may be elsewhere. */
  source?: { commit: string; repoUrl: string | null };
}

const skillName = (key: string) => key.startsWith("playbook:") ? "factory" : key;

function targetLabel(h: Handoff, docs: Map<string, DocEntry>): string {
  const d = docs.get(h.target);
  return `${kindLabel(h.kind)} \`${d?.title ?? h.target}\`${h.section ? ` § ${h.section}` : ""}`;
}

function upstreamLine(h: Handoff, docs: Map<string, DocEntry>): string {
  const from = docs.get(h.from);
  return `- ${from?.path ?? h.from}:${h.line} (${kindLabel(h.kind)}${h.section ? `, pointing at § ${h.section}` : ""}): "${h.sentence}"`;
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
  const date = new Date().toLocaleString("en-US", { hour12: false });
  const touched = new Set<string>();
  const notes = promptable(annotations, docs).sort(readingOrder(docs));
  const out: string[] = [
    `# estack Studio change request (${date})`,
    "",
    "Change the estack skills as each note below asks.",
    "",
    ...(source
      ? [
          `- These notes were written on a snapshot of ${source.repoUrl ? `${source.repoUrl} at ` : ""}commit \`${source.commit.slice(0, 7)}\`. If your checkout is not at that commit, first check that each quoted passage is still there; skip any that is gone, and say so.`,
        ]
      : []),
    "- Change only what each note points at, the smallest change that does what it asks.",
    "- Each note lists the handoffs it touches. After the change, check that the skills upstream and downstream still say the same thing, and change them too if needed.",
    "- When done, run `git diff --check`.",
    "- Do not commit. Finish by saying, note by note, what you did (or why not), and list the eval cases worth running.",
    "",
  ];

  const incomingOf = (doc: string) => {
    const list: Handoff[] = [];
    for (const l of handoffs.values()) for (const h of l) if (h.target === doc) list.push(h);
    return list;
  };

  notes.forEach((a, k) => {
    if (a.doc === "") {
      out.push(`## ${k + 1}. General (not one passage)`, "", "Note: " + a.comment.trim(), "");
      return;
    }
    const doc = docs.get(a.doc)!;
    const hit = resolveNote(a, docs)!;
    touched.add(a.doc);
    out.push(`## ${k + 1}. ${doc.path}:${hit.start}${hit.end > hit.start ? `–${hit.end}` : ""}`, "");
    out.push(...a.quote.split("\n").map((l) => `> ${l}`), "");
    if (hit.raw.replace(/\s+/g, " ").trim() !== a.quote.trim()) out.push("Markdown source:", "", "```md", hit.raw, "```", "");
    out.push("Note: " + a.comment.trim(), "");

    const blocks = parseBlocks(doc.text);
    const outgoing = (handoffs.get(a.doc) ?? []).filter((h) => h.line <= hit.end && h.endLine >= hit.start);
    // A caller that points at one section matters only for notes inside that section.
    const incoming = incomingOf(a.doc).filter((h) => {
      if (!h.section) return false;
      const r = sectionRange(blocks, h.section);
      return r !== null && hit.start >= r[0] && hit.start <= r[1];
    });
    if (outgoing.length || incoming.length) {
      out.push("Handoffs it touches:");
      for (const h of outgoing) {
        out.push(`- Downstream: this passage ${targetLabel(h, docs)}: "${h.sentence}"`);
        touched.add(h.target);
      }
      for (const h of incoming) out.push(upstreamLine(h, docs).replace(/^- /, "- From upstream: "));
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
      "## Upstream callers of these files",
      "",
      "After changing the files above, check these places still connect:",
      "",
    );
    for (const [d, list] of callers) {
      out.push(`\`${docs.get(d)?.path ?? d}\`:`, ...list.map((h) => upstreamLine(h, docs)), "");
    }
  }

  const names = new Set([...touched].map(skillName));
  // A note about the whole design can touch any case, so it asks for all of them.
  const general = notes.some((a) => a.doc === "");
  const cases = general ? evals : evals.filter((e) => e.tags.some((t) => names.has(t)) || e.tags.includes("all"));
  if (cases.length) {
    out.push("## Eval cases that may be affected", "");
    if (general) out.push("Includes a general note: run every eval.", "");
    for (const e of cases) out.push(`- \`${e.name}\`: ${e.description}`);
    out.push("");
  }
  return out.join("\n");
}
