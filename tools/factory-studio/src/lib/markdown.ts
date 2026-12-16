export interface ListItem {
  indent: number;
  mark: string;
  text: string;
  line: number;
  endLine: number;
}

export type Block =
  | { type: "front"; start: number; end: number; fields: [string, string][] }
  | { type: "h"; start: number; end: number; level: number; text: string }
  | { type: "code"; start: number; end: number; text: string }
  | { type: "quote"; start: number; end: number; text: string }
  | { type: "table"; start: number; end: number; rows: { line: number; cells: string[] }[] }
  | { type: "list"; start: number; end: number; items: ListItem[] }
  | { type: "p"; start: number; end: number; text: string };

/** The smallest piece of a document that can be anchored, diffed, or annotated. */
export interface Unit {
  start: number;
  end: number;
  raw: string;
  plain: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function inlineHtml(s: string): string {
  return s
    .split("`")
    .map((part, i) => {
      // Short code (a flag, a name) never breaks across lines; long paths may.
      if (i % 2) return part.length <= 24 ? `<code class="nw">${esc(part)}</code>` : `<code>${esc(part)}</code>`;
      let t = esc(part);
      t = t.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
      t = t.replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s.,;:)]|$)/g, "$1<i>$2</i>");
      t = t.replace(/(^|[\s(])_([^_\s][^_]*)_(?=[\s.,;:)]|$)/g, "$1<i>$2</i>");
      // Web links open in a new tab; other targets (relative paths) only show where they point.
      t = t.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
      t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<u title="$2">$1</u>');
      return t;
    })
    .join("");
}

/** Text as a reader sees it: no Markdown marks, single spaces. */
export function plain(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*]/g, "")
    .replace(/(^|[\s(])_([^_]+)_/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

const cache = new Map<string, Block[]>();

export function parseBlocks(text: string): Block[] {
  const hit = cache.get(text);
  if (hit) return hit;
  const lines = text.split("\n");
  const n = lines.length;
  const blocks: Block[] = [];
  let i = 0;
  if (lines[0] === "---") {
    let j = 1;
    while (j < n && lines[j] !== "---") j++;
    const fields: [string, string][] = [];
    for (const l of lines.slice(1, j)) {
      const m = l.match(/^([\w-]+):\s*(.*)$/);
      if (m) fields.push([m[1], m[2]]);
      else if (fields.length) fields[fields.length - 1][1] += " " + l.trim();
    }
    blocks.push({ type: "front", start: 1, end: j + 1, fields });
    i = j + 1;
  }
  const isStart = (x: string) => /^(#{1,6}\s|```|\s*\||>|\s*([-*]|\d+\.)\s)/.test(x) || x.trim().startsWith("<!--");
  while (i < n) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.trim().startsWith("<!--")) {
      let j = i;
      while (j < n && !lines[j].includes("-->")) j++;
      i = j + 1;
      continue;
    }
    if (l.startsWith("```")) {
      let j = i + 1;
      while (j < n && !lines[j].startsWith("```")) j++;
      blocks.push({ type: "code", start: i + 1, end: Math.min(j + 1, n), text: lines.slice(i + 1, j).join("\n") });
      i = j + 1;
      continue;
    }
    const h = l.match(/^(#{1,6})\s+(.*)/);
    if (h) { blocks.push({ type: "h", level: h[1].length, text: h[2], start: i + 1, end: i + 1 }); i++; continue; }
    if (l.trimStart().startsWith("|")) {
      let j = i;
      const rows: { line: number; cells: string[] }[] = [];
      while (j < n && lines[j].trimStart().startsWith("|")) {
        const r = lines[j].trim();
        if (!/^\|\s*:?-/.test(r)) rows.push({ line: j + 1, cells: r.replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim()) });
        j++;
      }
      blocks.push({ type: "table", rows, start: i + 1, end: j });
      i = j;
      continue;
    }
    if (l.startsWith(">")) {
      let j = i;
      while (j < n && lines[j].startsWith(">")) j++;
      blocks.push({ type: "quote", text: lines.slice(i, j).map((x) => x.replace(/^>\s?/, "")).join(" "), start: i + 1, end: j });
      i = j;
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      let j = i;
      const items: ListItem[] = [];
      while (j < n) {
        const x = lines[j];
        const lm = x.match(/^(\s*)([-*]|\d+\.)\s+(.*)/);
        if (lm) { items.push({ indent: lm[1].length, mark: lm[2], text: lm[3], line: j + 1, endLine: j + 1 }); j++; }
        else if (x.trim() && /^\s+/.test(x) && !x.trim().startsWith("|") && items.length) { items[items.length - 1].text += " " + x.trim(); j++; }
        else break;
      }
      items.forEach((it, k) => (it.endLine = k + 1 < items.length ? items[k + 1].line - 1 : j));
      blocks.push({ type: "list", items, start: i + 1, end: j });
      i = j;
      continue;
    }
    let j = i;
    const buf: string[] = [];
    while (j < n && lines[j].trim() && (j === i || !isStart(lines[j]))) { buf.push(lines[j]); j++; }
    blocks.push({ type: "p", text: buf.join(" "), start: i + 1, end: j });
    i = j;
  }
  cache.set(text, blocks);
  return blocks;
}

export function unitsOf(blocks: Block[]): Unit[] {
  const out: Unit[] = [];
  const push = (start: number, end: number, raw: string) => out.push({ start, end, raw, plain: plain(raw) });
  for (const b of blocks) {
    switch (b.type) {
      case "front": push(b.start, b.end, b.fields.map(([k, v]) => `${k}: ${v}`).join(" ")); break;
      case "list": for (const it of b.items) push(it.line, it.endLine, it.text); break;
      case "table": for (const r of b.rows) push(r.line, r.line, r.cells.join(" | ")); break;
      case "h": case "quote": case "p": push(b.start, b.end, b.text); break;
      case "code": push(b.start, b.end, b.text); break;
    }
  }
  return out;
}

/** Letters and digits only, so list marks, table pipes and line breaks in a page selection do not matter. */
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const stripMarks = (quote: string) =>
  quote
    .split("\n")
    .map((l) => l.replace(/^\s*(?:•|\d+\.)\s+/, ""))
    .join(" ");
const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** Below this many letters and digits a quote is matched only literally, on word boundaries, near its line. */
const SHORT = 12;
/** How far a short quote may move before it counts as gone instead of matching an unrelated repeat. */
const SHORT_DRIFT = 10;

/** A located quote: the source lines it covers. Shaped like a Unit, so callers can treat it as one. */
export interface Hit extends Unit {
  /** The quote also appears elsewhere in the document; the hit is the one nearest the recorded line. */
  ambiguous: boolean;
}

/**
 * Where a quote copied from the rendered page lives in the source, or null when the text is gone.
 * The quote must still be there in full; `near` (the line it was taken from) picks between repeats.
 * Literal text is tried first. Ignoring punctuation and spacing is a fallback for long quotes only,
 * where it cannot land inside an unrelated word.
 */
export function locate(units: Unit[], quote: string, near?: number): Hit | null {
  if (!units.length) return null;
  // The passage at the recorded line still holds the quote: that is where it was taken from, even when
  // the quote is part of a longer word there ("merge" selected inside "merged").
  if (near !== undefined) {
    const q = norm(quote);
    const at = units.find((u) => u.start <= near && u.end >= near);
    if (at && q.length >= 1 && norm(at.plain).includes(q)) {
      const elsewhere = units.some((u) => u !== at && norm(u.plain).includes(q));
      return { ...at, ambiguous: elsewhere };
    }
  }
  const short = key(quote).length < SHORT;
  const tries: [string[], string, boolean][] = [
    [units.map((u) => norm(u.plain)), norm(quote), true],
    [units.map((u) => norm(u.plain)), norm(stripMarks(quote)), true],
  ];
  if (!short) {
    tries.push([units.map((u) => key(u.plain)), key(quote), false], [units.map((u) => key(u.plain)), key(stripMarks(quote)), false]);
  }
  for (const [texts, q, literal] of tries) {
    const hit = find(units, texts, q, literal ? " " : "", literal && short, near);
    if (hit && short && near !== undefined && Math.abs(hit.start - near) > SHORT_DRIFT && !(hit.start <= near && hit.end >= near)) return null;
    if (hit) return hit;
  }
  return null;
}

function find(units: Unit[], texts: string[], q: string, sep: string, wholeWords: boolean, near?: number): Hit | null {
  if (q.length < 2) return null;
  const offsets: number[] = [];
  let joined = "";
  texts.forEach((t, i) => {
    if (i) joined += sep;
    offsets.push(joined.length);
    joined += t;
  });
  const unitAt = (pos: number) => {
    let i = 0;
    while (i + 1 < offsets.length && offsets[i + 1] <= pos) i++;
    return i;
  };
  const found: [number, number][] = [];
  for (let pos = joined.indexOf(q); pos >= 0; pos = joined.indexOf(q, pos + 1)) {
    if (wholeWords && (isWord(joined[pos - 1]) || isWord(joined[pos + q.length]))) continue;
    found.push([unitAt(pos), unitAt(pos + q.length - 1)]);
  }
  if (!found.length) return null;
  const dist = (f: [number, number]) => (near === undefined ? 0 : near >= units[f[0]].start && near <= units[f[1]].end ? -1 : Math.abs(units[f[0]].start - near));
  const [a, b] = found.reduce((best, f) => (dist(f) < dist(best) ? f : best));
  const covered = units.slice(a, b + 1);
  return {
    start: covered[0].start,
    end: covered[covered.length - 1].end,
    raw: covered.map((u) => u.raw).join("\n"),
    plain: covered.map((u) => u.plain).join(" "),
    ambiguous: found.length > 1,
  };
}

/** The line range a heading's section covers, or null when no heading matches. */
export function sectionRange(blocks: Block[], section: string): [number, number] | null {
  const h = blocks.find((b) => b.type === "h" && b.text.toLowerCase().includes(section.toLowerCase()));
  if (!h || h.type !== "h") return null;
  const next = blocks.find((b) => b.type === "h" && b.start > h.start && b.level <= h.level);
  return [h.start, next ? next.start - 1 : Number.MAX_SAFE_INTEGER];
}

export function headingAt(blocks: Block[], line: number): string | null {
  let found: string | null = null;
  for (const b of blocks) {
    if (b.start > line) break;
    if (b.type === "h" && b.level >= 2) found = plain(b.text);
  }
  return found;
}
