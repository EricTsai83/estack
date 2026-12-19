import { diffLines } from "./diff.ts";
import { locate, parseBlocks, unitsOf } from "./markdown.ts";

/** Where a line of a generated station skill came from in its station: copied as is, or rewritten by the generator. */
type Origin = { line: number; exact: boolean };

/**
 * Maps each line of a generated copy to its station source line. Copied lines match exactly; a line the
 * generator rewrote (scripts/sync-stations.py `replace`) pairs with the source line it replaced. Lines the
 * generator added (frontmatter, the standalone preamble, the Reply) have no source.
 */
export function sourceMap(generated: string, source: string): Map<number, Origin> {
  const map = new Map<number, Origin>();
  const ops = diffLines(source, generated);
  // Everything before the first copied text is the generator's header (frontmatter, preamble): no source.
  let body = false;
  for (let k = 0; k < ops.length; ) {
    if (ops[k].type === "eq") {
      if (ops[k].text.trim()) body = true;
      map.set(ops[k].newLine!, { line: ops[k].oldLine!, exact: true });
      k++;
      continue;
    }
    // A run of changes: removed source lines followed by added generated lines, paired in order.
    const dels: number[] = [];
    const adds: number[] = [];
    // Blank lines carry no text to anchor, and pairing them would shift the pairs after them.
    for (; k < ops.length && ops[k].type !== "eq"; k++) if (ops[k].text.trim()) (ops[k].type === "del" ? dels : adds).push(k);
    if (body) adds.forEach((a, i) => {
      const d = dels[i];
      if (d !== undefined) map.set(ops[a].newLine!, { line: ops[d].oldLine!, exact: false });
    });
  }
  return map;
}

/** Where a note taken on a generated copy belongs in the station source, or why it stays put. */
export type Remap =
  | { kind: "exact" | "rewritten"; quote: string; line: number; endLine: number }
  | { kind: "generator-only" }
  /** The selection mixes generator text with station text: two different files to change. */
  | { kind: "mixed" };

export function remapToSource(generated: string, source: string, q: { quote: string; line: number; endLine: number }): Remap {
  const map = sourceMap(generated, source);
  const lines = generated.split("\n");
  const origins: Origin[] = [];
  let unmapped = 0;
  for (let l = q.line; l <= q.endLine; l++) {
    const o = map.get(l);
    if (o) origins.push(o);
    // Blank lines, frontmatter fences, and HTML comments are not text anyone selects.
    else if (lines[l - 1]?.trim() && !/^(---|<!--)/.test(lines[l - 1].trim())) unmapped++;
  }
  if (!origins.length) return { kind: "generator-only" };
  if (unmapped) return { kind: "mixed" };
  const units = unitsOf(parseBlocks(source));
  if (origins.every((o) => o.exact)) {
    const hit = locate(units, q.quote, origins[0].line);
    if (hit) return { kind: "exact", quote: q.quote, line: hit.start, endLine: hit.end };
  }
  // The generator rewrote some of this text, so the quote is not in the source: take the whole source passage.
  const from = Math.min(...origins.map((o) => o.line));
  const to = Math.max(...origins.map((o) => o.line));
  const covered = units.filter((u) => u.end >= from && u.start <= to);
  if (!covered.length) return { kind: "generator-only" };
  return {
    kind: "rewritten",
    quote: covered.map((u) => u.plain).join("\n"),
    line: covered[0].start,
    endLine: covered[covered.length - 1].end,
  };
}
