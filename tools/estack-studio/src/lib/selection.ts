import type { Studio } from "../context.ts";
import { remapToSource } from "./generated.ts";

export interface Quote {
  doc: string;
  quote: string;
  line: number;
  endLine: number;
}

const MAX_QUOTE = 4000;

/** Clear both the main toolbar and the narrow-screen skill/section controls. */
export function topBar() {
  const style = getComputedStyle(document.documentElement);
  return (parseFloat(style.getPropertyValue("--top")) || 0) + (parseFloat(style.getPropertyValue("--jump-height")) || 0);
}

export type Float = { x: number; y: number; el?: HTMLElement } & ({ ok: true; q: Quote } | { ok: false; reason: string });

/**
 * The selected source text: list marks and
 * other interface text are left out, and table cells keep their separators.
 */
function selectedText(range: Range): string {
  const frag = range.cloneContents();
  frag.querySelectorAll(".bl, .front-note, [data-ui]").forEach((e) => e.remove());
  const units = [...frag.querySelectorAll<HTMLElement>("[data-start]")].filter((u) => !u.parentElement?.closest("[data-start]"));
  const text = (el: Element | DocumentFragment) => {
    const cells = [...el.querySelectorAll("th, td")];
    if (cells.length) return cells.map((c) => (c.textContent ?? "").trim()).join(" | ");
    const fields = [...el.querySelectorAll(".front-field")];
    if (fields.length) return fields.map((f) => (f.textContent ?? "").trim()).join("\n");
    return el.textContent ?? "";
  };
  const raw = units.length ? units.map(text).join("\n") : text(frag);
  return raw
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

/** Why a quote cannot be commented as one piece, if it cannot: on a generated copy, generator text and station text go to different files. */
function mixedReason(studio: Studio, q: Quote): string | null {
  const d = studio.docs.get(q.doc);
  const source = d?.generated ? studio.docs.get(`station:${d.title}`) : undefined;
  if (!d || !source || remapToSource(d.text, source.text, q).kind !== "mixed") return null;
  return "Selection mixes generator text and source text; select them separately";
}

/** The selection inside `root` as a quote, or why it cannot be one. */
export function readSelection(root: HTMLElement, studio: Studio): Float | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  if ([sel.anchorNode, sel.focusNode].some((n) => (n instanceof Element ? n : n?.parentElement)?.closest("[data-ui]"))) return null;
  if ([...root.querySelectorAll("[data-ui][lang]")].some((el) => range.intersectsNode(el))) return null;
  const unitOf = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>("[data-doc][data-start]") ?? null;
  const a = unitOf(sel.anchorNode);
  const b = unitOf(sel.focusNode);
  // The button sits above the selection; when its top has scrolled away, beside the end you dragged to.
  const rect = range.getBoundingClientRect();
  // Kept clear of the screen edges (the button is centred on x and can be wide when it explains a refusal).
  const clampX = (x: number) => Math.min(Math.max(x, 150), innerWidth - 150);
  let at = { x: clampX(rect.left + rect.width / 2), y: rect.top };
  if (rect.top < topBar() + 40 && sel.focusNode) {
    const caret = document.createRange();
    caret.setStart(sel.focusNode, sel.focusOffset);
    const c = caret.getClientRects()[0];
    if (c) at = { x: clampX(c.left), y: c.top };
  }
  if (!a || !b) return null;
  if (a.dataset.doc !== b.dataset.doc) return { ...at, ok: false, reason: "Selection spans two files; select text in one file" };
  const text = selectedText(range);
  if (text.length < 2) return null;
  if (text.length > MAX_QUOTE) return { ...at, ok: false, reason: `Selection is over ${MAX_QUOTE} characters; comment in parts` };
  const lines = [a, b].flatMap((el) => [Number(el.dataset.start), Number(el.dataset.end)]);
  const first = a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? b : a;
  const q = { doc: a.dataset.doc!, quote: text, line: Math.min(...lines), endLine: Math.max(...lines) };
  const mixed = mixedReason(studio, q);
  if (mixed) return { ...at, ok: false, reason: mixed };
  return { ...at, el: first, ok: true, q };
}
