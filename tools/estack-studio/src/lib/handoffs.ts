import type { DocEntry, Handoff, HandoffKind } from "../types.ts";
import { parseBlocks, unitsOf, plain } from "./markdown.ts";

/**
 * Handoffs are read from the wording the skills already use:
 *   - "read `stations/diagnose-locally.md`"            → opens a station
 *   - "call the Skill tool with `prove-it`"     → calls a skill
 *   - "the user says \"ship\" (`ship`)"          → a skill only the user can start
 * A skill name that is only mentioned ("such as `diagnose-locally`", "the `prove-it` report",
 * "the skill that called you") is left out.
 */

const PLAYBOOK_RE = /`playbooks\/([a-z0-9-]+)\.md`/g;
const STATION_RE = /`(?:(?:\.\.\/)?stations\/)?(diagnose-locally|architect|prototype|statechart(?:\/statechart)?)\.md`/g;
const NAME_RE = /`([a-z][a-z0-9-]+)`/g;

const SKIP_BEFORE = /(such as|e\.g\.|for example|outside|like)\s*$/i;
const SKIP_AFTER = /^\s*(report\b|skill ran|describes|does\b|at its next step|continues at|passed|would\b|is not installed)/i;
const BACK_REFERENCE = /(called you|started this run|that called)/i;
const GATED = /(names one|the user says|only when the user|user names)/i;

/** Skills that only talk about other skills, so the names in their text are not handoffs. */
const NOT_A_CHAIN = new Set(["estack-guide"]);

/** The sentence around `index`; with `withCondition`, also a preceding "When …" sentence it depends on. */
function sentenceAround(text: string, index: number, withCondition = false): string {
  let start = 0;
  const before = text.slice(0, index);
  const re = /[.!?]\s+(?=[A-Z`*"(])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(before))) start = m.index + m[0].length;
  const after = text.slice(index);
  const endMatch = after.match(/[.!?](\s+(?=[A-Z`*"(])|\s*$)/);
  const end = endMatch && endMatch.index !== undefined ? index + endMatch.index + 1 : text.length;
  // Keep the previous sentence when it gives the condition for this call.
  if (withCondition && start > 0) {
    let prev = 0;
    const head = text.slice(0, start).trimEnd();
    const re2 = /[.!?]\s+(?=[A-Z`*"(])/g;
    while ((m = re2.exec(head))) prev = m.index + m[0].length;
    if (/^(When|If|Unless|Only|After|Before|Once)\b/.test(text.slice(prev))) start = prev;
  }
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
        list.push({ from: doc.key, line: unit.start, endLine: unit.end, target, section, kind, sentence: sentenceAround(unit.raw, index, true) });
      };
      for (const m of unit.raw.matchAll(PLAYBOOK_RE)) {
        add(`playbook:${m[1]}`, "playbook", m.index ?? 0);
      }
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

/** What a connection is, apart from how its sentence is worded. */
export function handoffKey(h: Handoff): string {
  return `${h.from}→${h.target}#${h.section ?? ""}|${h.kind}`;
}

export interface HandoffDelta {
  added: Handoff[];
  removed: Handoff[];
  /** Same connection, reworded: its condition or wording changed. */
  reworded: { before: Handoff; after: Handoff }[];
}

/** Compare two versions of one document's handoffs, pairing repeats of the same connection in order. */
export function diffHandoffs(before: Handoff[], now: Handoff[]): HandoffDelta {
  const group = (list: Handoff[]) => {
    const m = new Map<string, Handoff[]>();
    for (const h of list) m.set(handoffKey(h), [...(m.get(handoffKey(h)) ?? []), h]);
    return m;
  };
  const b = group(before);
  const n = group(now);
  const out: HandoffDelta = { added: [], removed: [], reworded: [] };
  for (const k of new Set([...b.keys(), ...n.keys()])) {
    // Unchanged occurrences pair with each other first, so dropping one of three identical
    // connections reads as one removal, not as rewordings of the ones that slid up.
    const was = [...(b.get(k) ?? [])];
    const is = [...(n.get(k) ?? [])];
    for (let i = was.length - 1; i >= 0; i--) {
      const j = is.findIndex((h) => h.sentence === was[i].sentence);
      if (j >= 0) {
        was.splice(i, 1);
        is.splice(j, 1);
      }
    }
    const pairs = Math.min(was.length, is.length);
    for (let i = 0; i < pairs; i++) out.reworded.push({ before: was[i], after: is[i] });
    out.removed.push(...was.slice(pairs));
    out.added.push(...is.slice(pairs));
  }
  return out;
}

export function kindLabel(kind: HandoffKind): string {
  if (kind === "call") return "calls";
  if (kind === "gated") return "only when asked";
  return kind === "playbook" ? "opens playbook" : "opens station";
}
