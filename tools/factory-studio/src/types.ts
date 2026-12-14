export type DocKind = "skill" | "station";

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
  title: string;
  body: string;
  status: "open" | "draft";
  anchors: IssueAnchor[];
}

export interface ScenarioRow {
  lane: number;
  text: string;
  who?: string;
  flag?: "warn" | "bad";
  issue?: number;
  doc?: string;
}

export interface Scenario {
  id: string;
  label: string;
  intro: string;
  rows: ScenarioRow[];
}

export interface Snapshot {
  repoRoot: string;
  branch: string;
  baseRef: string;
  baseOk: boolean;
  generatedAt: string;
  groups: string[];
  docs: DocEntry[];
  evals: EvalCase[];
  issues: Issue[];
  lanes: string[];
  scenarios: Scenario[];
}

export interface Annotation {
  id: string;
  doc: string;
  quote: string;
  comment: string;
  createdAt: string;
}

export type HandoffKind = "call" | "gated" | "station";

export interface Handoff {
  from: string;
  line: number;
  endLine: number;
  target: string;
  section?: string;
  kind: HandoffKind;
  sentence: string;
}
