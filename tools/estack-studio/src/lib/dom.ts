/** The visible band of the side panel: below its sticky head, above its foot when the foot is pinned. */
function band(panel: HTMLElement) {
  const box = panel.getBoundingClientRect();
  const head = panel.querySelector<HTMLElement>(".panel-head");
  const foot = panel.querySelector<HTMLElement>(".panel-foot");
  const top = head && getComputedStyle(head).position === "sticky" ? head.getBoundingClientRect().bottom : box.top;
  const pinned = foot && getComputedStyle(foot).position === "sticky";
  const bottom = Math.min(box.bottom, innerHeight, pinned ? foot.getBoundingClientRect().top : Infinity);
  return { top: top + 8, bottom: bottom - 8 };
}

/** Scroll a card inside the side panel so it sits just below the panel's sticky head. Only the panel moves. */
export function revealInPanel(card: HTMLElement) {
  const panel = card.closest<HTMLElement>(".panel");
  if (!panel) return;
  panel.scrollTop += card.getBoundingClientRect().top - band(panel).top;
}

/**
 * Make sure `el` (a text box) is inside the panel's visible band, scrolling only the panel. When it does not
 * fit, its top wins, so the caret is always on screen.
 */
export function keepInPanel(el: HTMLElement) {
  const panel = el.closest<HTMLElement>(".panel");
  if (!panel) return;
  const { top, bottom } = band(panel);
  const r = el.getBoundingClientRect();
  if (r.bottom > bottom) panel.scrollTop += Math.min(r.bottom - bottom, r.top - top);
  else if (r.top < top) panel.scrollTop -= top - r.top;
}

/**
 * Whether `el` can be seen: below the sticky top bar, above the screen's bottom, and not behind the
 * bottom sheet a narrow screen puts over the page.
 */
export function onScreen(el: Element) {
  const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--top")) || 0;
  const panel = document.querySelector<HTMLElement>(".panel");
  const sheet = panel && getComputedStyle(panel).position === "fixed" ? panel.getBoundingClientRect().top : innerHeight;
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.top >= bar && r.bottom <= Math.min(innerHeight, sheet);
}

/** Focus a text box with the caret at the end, ready to add to what is there. */
export function focusAtEnd(box: HTMLTextAreaElement) {
  box.focus({ preventScroll: true });
  box.setSelectionRange(box.value.length, box.value.length);
}
