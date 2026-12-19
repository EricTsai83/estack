import type { DocEntry } from "../types.ts";
import { groupLabel } from "./i18n.ts";
import { parseBlocks, plain, unitsOf } from "./markdown.ts";

interface Hit {
  doc: DocEntry;
  line?: number;
  text: string;
}

export function indexSkills(docs: DocEntry[]) {
  return docs.map((doc) => {
    const blocks = parseBlocks(doc.text);
    const headings = new Set(blocks.filter((b) => b.type === "h").map((b) => b.start));
    const units = unitsOf(blocks);
    if (blocks[0]?.type === "front") {
      const description = blocks[0].fields.find(([k]) => k === "description");
      if (description) units[0].plain = plain(description[1]);
    }
    const passages = units.map((unit) => ({
      line: unit.start,
      heading: headings.has(unit.start),
      text: unit.plain,
      lower: unit.plain.toLowerCase(),
    }));
    return { doc, title: doc.title.toLowerCase(), passages };
  });
}

/** Preserve library and source order within each tier of matches. */
export function searchSkills(index: ReturnType<typeof indexSkills>, query: string): Hit[] {
  const needle = query.trim().toLowerCase();
  const exact: Hit[] = [],
    prefixes: Hit[] = [],
    titles: Hit[] = [],
    headings: Hit[] = [],
    passages: Hit[] = [];
  for (const { doc, title, passages: units } of index) {
    if (title.includes(needle)) {
      const tier = title === needle ? exact : title.startsWith(needle) ? prefixes : titles;
      tier.push({ doc, text: groupLabel(doc.group) });
    }
    if (!needle) continue;
    for (const unit of units) {
      const start = unit.lower.indexOf(needle);
      if (start < 0 || (unit.heading && unit.lower === title)) continue;
      const text = (start > 36 ? "…" : "") + unit.text.slice(Math.max(0, start - 36), start + needle.length + 80);
      (unit.heading ? headings : passages).push({ doc, line: unit.line, text });
    }
  }
  return [...exact, ...prefixes, ...titles, ...headings, ...passages];
}
