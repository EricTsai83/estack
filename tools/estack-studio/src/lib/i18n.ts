/** "1 note" / "2 notes". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The picker's group ids (plugin/snapshot.ts), named in English. */
export function groupLabel(id: string): string {
  if (id === "entry") return "Entry points";
  if (id === "exit") return "Exits";
  if (id === "playbook") return "Playbooks";
  if (id === "station") return "Stations (files inside factory)";
  if (id === "generated") return "Standalone station skills (generated)";
  if (id === "other") return "Other";
  return id;
}

/** Review data (review/*.json) may give a text in both languages. */
export type Text = string | { zh: string; en: string };

/** Read the English copy from existing bilingual review data. */
export const pick = (t: Text | undefined): string => (t === undefined ? "" : typeof t === "string" ? t : t.en);
