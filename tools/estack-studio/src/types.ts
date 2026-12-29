import type { Text } from "./lib/i18n.ts";
export type DocKind = "skill" | "station" | "playbook";

export interface DocEntry {
  key: string;
  path: string;
  title: string;
  kind: DocKind;
  group: string;
  /** A standalone station skill generated from factory's station file. */
  generated: boolean;
  text: string;
  /** The same file at the base ref, or null when it does not exist there. */
  base: string | null;
}

export interface EvalCase {
  name: string;
  description: string;
  tags: string[];
}

export interface IssueAnchor {
  doc: string;
  quote: string;
}

export interface Issue {
  id: number;
  sev: "high" | "mid" | "low";
  title: Text;
  body: Text;
  status: "open" | "draft";
  anchors: IssueAnchor[];
}

export interface ScenarioRow {
  lane: number;
  text: Text;
  who?: Text;
  flag?: "warn" | "bad";
  issue?: number;
  doc?: string;
  /** A phrase in `doc` that the card should open at. */
  quote?: string;
}

export interface Scenario {
  id: string;
  label: Text;
  intro: Text;
  rows: ScenarioRow[];
}

export interface Snapshot {
  /** The commit the skills were read at. In the dev server the files may also hold uncommitted edits. */
  commit: string | null;
  /** The repository's web address, e.g. https://github.com/owner/repo, or null. */
  repoUrl: string | null;
  branch: string;
  baseRef: string;
  baseOk: boolean;
  generatedAt: string;
  groups: string[];
  docs: DocEntry[];
  evals: EvalCase[];
  /** Only the local editor includes review notes. */
  issues?: Issue[];
  lanes: Text[];
  scenarios: Scenario[];
}

export interface Annotation {
  id: string;
  /** The document key, or "" for a note about the design as a whole. */
  doc: string;
  quote: string;
  /** Source lines the selection covered when the note was made. */
  line?: number;
  endLine?: number;
  comment: string;
  createdAt: string;
  /** The review issue this note was added from, so editing the comment does not allow a second copy. */
  issue?: number;
}

export type HandoffKind = "call" | "gated" | "station" | "playbook";

export interface Handoff {
  from: string;
  line: number;
  endLine: number;
  target: string;
  section?: string;
  kind: HandoffKind;
  sentence: string;
}
