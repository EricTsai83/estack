import type { DocEntry, Handoff, HandoffKind } from "../types.ts";
import { parseBlocks, unitsOf, plain } from "./markdown.ts";

/**
 * Handoffs are read from the wording the skills already use:
 *   - "read `stations/diagnose.md`"            → opens a station
 *   - "call the Skill tool with `prove-it`"     → calls a skill
 *   - "the user says \"ship\" (`ship`)"          → a skill only the user can start
 * A skill name that is only mentioned ("such as `diagnose`", "the `prove-it` report",
 * "the skill that called you") is left out.
 */

const STATION_RE = /`(?:stations\/)?(diagnose|shape-first|prototype|statechart(?:\/statechart)?)\.md`/g;
const NAME_RE = /`([a-z][a-z0-9-]+)`/g;

const SKIP_BEFORE = /(such as|e\.g\.|for example|outside|like)\s*$/i;
const SKIP_AFTER = /^\s*(report\b|skill ran|describes|does\b|at its next step|continues at|passed|would\b|is not installed)/i;
const BACK_REFERENCE = /(called you|started this run|that called)/i;
const GATED = /(names one|the user says|only when the user|user names)/i;

/** Skills whose text is about writing skills, so their examples are not handoffs. */
const NOT_A_CHAIN = new Set(["write-skill"]);

function sentenceAround(text: string, index: number): string {
  let start = 0;
  const before = text.slice(0, index);
  const re = /[.!?]\s+(?=[A-Z`*"(])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(before))) start = m.index + m[0].length;
  const after = text.slice(index);
  const endMatch = after.match(/[.!?](\s+(?=[A-Z`*"(])|\s*$)/);
  const end = endMatch && endMatch.index !== undefined ? index + endMatch.index + 1 : text.length;
  return plain(text.slice(start, end));
}

export function extractHandoffs(docs: DocEntry[], which: "text" | "base"): Map<string, Handoff[]> {
  const skillNames = new Set(docs.filter((d) => d.kind === "skill").map((d) => d.key));
  const out = new Map<string, Handoff[]>();
  for (const doc of docs) {
    const text = which === "text" ? doc.text : doc.base;
    const list: Handoff[] = [];
    out.set(doc.key, list);
    if (text == null || NOT_A_CHAIN.has(doc.key) || doc.generated) continue;
    for (const unit of unitsOf(parseBlocks(text))) {
      const seen = new Set<string>();
      const add = (target: string, kind: HandoffKind, index: number, section?: string) => {
        const id = `${target}#${section ?? ""}`;
        if (seen.has(id)) return;
        seen.add(id);
        list.push({ from: doc.key, line: unit.start, endLine: unit.end, target, section, kind, sentence: sentenceAround(unit.raw, index) });
      };
      for (const m of unit.raw.matchAll(STATION_RE)) {
        add(`station:${m[1].split("/")[0]}`, "station", m.index ?? 0);
      }
      for (const m of unit.raw.matchAll(NAME_RE)) {
        const name = m[1];
        const at = m.index ?? 0;
        if (!skillNames.has(name) || name === doc.key) continue;
        const sentence = sentenceAround(unit.raw, at);
        const before = unit.raw.slice(Math.max(0, at - 40), at);
        const after = unit.raw.slice(at + m[0].length, at + m[0].length + 30);
        if (SKIP_BEFORE.test(before) || SKIP_AFTER.test(after) || BACK_REFERENCE.test(sentence)) continue;
        const section = sentence.match(/continue at its (\w+) step/i)?.[1];
        add(name, GATED.test(sentence) ? "gated" : "call", at, section);
      }
    }
  }
  return out;
}

export function handoffKey(h: Handoff): string {
  return `${h.from}→${h.target}#${h.section ?? ""}|${h.kind}|${h.sentence}`;
}

export const KIND_LABEL: Record<HandoffKind, string> = {
  call: "呼叫",
  gated: "點名才跑",
  station: "打開 station",
};
