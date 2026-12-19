/**
 * Interface language. Every string sits where it is used, in both languages: `tr("中文", "English")`.
 * The choice lives in a module variable so plain functions (prompt building, labels) read it too; App keeps
 * it in state as well, so switching re-renders the whole tree.
 */
export type Lang = "zh" | "en";

const KEY = "fs-lang";

function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "zh" || saved === "en") return saved;
  } catch {
    /* storage unavailable */
  }
  return typeof navigator === "undefined" || /^zh\b/i.test(navigator.language) ? "zh" : "en";
}

let current: Lang = initial();
apply(current);

function apply(lang: Lang) {
  // Outside a browser (tests importing the store), there is no page to label.
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
}

export const getLang = () => current;

/** Switch now (before the re-render that follows), and remember it unless `remember` is false. */
export function setLang(lang: Lang, remember = true) {
  current = lang;
  apply(lang);
  if (!remember) return;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* storage unavailable */
  }
}

export const LANG_KEY = KEY;

/** The string for the interface language. */
export const tr = (zh: string, en: string) => (current === "en" ? en : zh);

/** Locale for dates and times. */
export const locale = () => (current === "en" ? "en-US" : "zh-TW");

/** "1 note" / "2 notes". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The picker's group ids (plugin/snapshot.ts), named in the interface language. */
export function groupLabel(id: string): string {
  if (id === "entry") return tr("入口", "Entry points");
  if (id === "exit") return tr("出口", "Exits");
  if (id === "station") return tr("station（factory 內的檔案）", "Stations (files inside factory)");
  if (id === "generated") return tr("獨立 station skill（自動產生）", "Standalone station skills (generated)");
  if (id === "other") return tr("其他", "Other");
  return id;
}

/** Review data (review/*.json) may give a text in both languages. */
export type Text = string | { zh: string; en: string };

/** A review text in the interface language. */
export const pick = (t: Text | undefined): string => (t === undefined ? "" : typeof t === "string" ? t : current === "en" ? t.en : t.zh);
