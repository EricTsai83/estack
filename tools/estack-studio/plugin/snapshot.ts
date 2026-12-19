import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { DocEntry, EvalCase, Issue, Scenario, Snapshot } from "../src/types.ts";

/** Reading order in the picker. A skill not listed here lands in "other". The page names each group id in its own language (groupLabel in src/lib/i18n.ts). */
const GROUPS: [string, string[]][] = [
  ["entry", ["fix-bugs-or-build-features", "ship", "explain", "adversarial-review", "review-loop", "council", "setup-pr-template-and-ci"]],
  ["exit", ["prove-it", "file-pr", "babysit-pr", "leaving-pr-comments"]],
];
const STATION_GROUP = "station";
const GENERATED_GROUP = "generated";
const OTHER_GROUP = "other";

function git(repoRoot: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 16 * 1024 * 1024 });
  } catch {
    return null;
  }
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** The repository's web address, for linking a snapshot to its commit; null when there is no GitHub-style remote. */
function repoUrlOf(repoRoot: string): string | null {
  // In GitHub Actions the repository is named by the environment, with no credentials anywhere near it.
  if (process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY) return `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}`;
  const remote = git(repoRoot, ["remote", "get-url", "origin"])?.trim();
  if (!remote) return null;
  // git@host:owner/repo(.git) or https://[user@]host/owner/repo(.git); a token in the URL is never kept.
  const m = remote.match(/^git@([^:]+):(.+?)(?:\.git)?$/) ?? remote.match(/^https?:\/\/(?:[^@/]+@)?([^/]+)\/(.+?)(?:\.git)?\/?$/);
  return m ? `https://${m[1]}/${m[2]}` : null;
}

function groupOf(key: string, generated: boolean): string {
  if (key.startsWith("station:")) return STATION_GROUP;
  if (generated) return GENERATED_GROUP;
  for (const [name, keys] of GROUPS) if (keys.includes(key)) return name;
  return OTHER_GROUP;
}

function listDocFiles(repoRoot: string): { key: string; rel: string; title: string; kind: DocEntry["kind"] }[] {
  const out: { key: string; rel: string; title: string; kind: DocEntry["kind"] }[] = [];
  const skillsDir = path.join(repoRoot, "skills");
  for (const name of fs.readdirSync(skillsDir).sort()) {
    if (fs.existsSync(path.join(skillsDir, name, "SKILL.md"))) {
      out.push({ key: name, rel: `skills/${name}/SKILL.md`, title: name, kind: "skill" });
    }
  }
  const stationsDir = path.join(skillsDir, "fix-bugs-or-build-features", "stations");
  if (fs.existsSync(stationsDir)) {
    for (const ent of fs.readdirSync(stationsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (ent.isFile() && ent.name.endsWith(".md")) {
        const name = ent.name.slice(0, -3);
        out.push({ key: `station:${name}`, rel: `skills/fix-bugs-or-build-features/stations/${ent.name}`, title: name, kind: "station" });
      } else if (ent.isDirectory() && fs.existsSync(path.join(stationsDir, ent.name, `${ent.name}.md`))) {
        out.push({ key: `station:${ent.name}`, rel: `skills/fix-bugs-or-build-features/stations/${ent.name}/${ent.name}.md`, title: ent.name, kind: "station" });
      }
    }
  }
  return out;
}

function readEvals(repoRoot: string): EvalCase[] {
  const dir = path.join(repoRoot, "evals");
  if (!fs.existsSync(dir)) return [];
  const cases: EvalCase[] = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name, "case.yaml");
    if (!fs.existsSync(file)) continue;
    const yaml = fs.readFileSync(file, "utf8");
    const tags = (yaml.match(/^tags:\s*\[(.*)\]/m)?.[1] ?? "").split(",").map((t) => t.trim()).filter(Boolean);
    const description = (yaml.match(/^description:\s*"?(.*?)"?\s*$/m)?.[1] ?? "").replace(/\\"/g, '"');
    cases.push({ name, description, tags });
  }
  return cases;
}

export function buildSnapshot(repoRoot: string, studioRoot: string, requestedBase = "main", audience: "public" | "local" = "public"): Snapshot {
  const baseRef = requestedBase.trim() || "main";
  // Only a plain ref name reaches git; anything else is reported as not found.
  const baseOk = /^[\w./-]+$/.test(baseRef) && git(repoRoot, ["rev-parse", "--verify", "--quiet", `${baseRef}^{commit}`]) !== null;
  const groups = [...GROUPS.map(([g]) => g), STATION_GROUP, OTHER_GROUP, GENERATED_GROUP];
  const rank = (d: DocEntry) => {
    const listed = GROUPS.find(([g]) => g === d.group)?.[1].indexOf(d.key) ?? -1;
    return groups.indexOf(d.group) * 1000 + (listed >= 0 ? listed : 999);
  };
  const docs: DocEntry[] = listDocFiles(repoRoot)
    .map((f) => {
      const text = fs.readFileSync(path.join(repoRoot, f.rel), "utf8");
      const generated = f.kind === "skill" && text.includes("Generated from skills/fix-bugs-or-build-features/stations");
      // Without a base, treat every file as unchanged instead of new.
      const base = baseOk ? git(repoRoot, ["show", `${baseRef}:${f.rel}`]) : text;
      return { key: f.key, path: f.rel, title: f.title, kind: f.kind, group: groupOf(f.key, generated), generated, text, base };
    })
    .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
  const flow = readJson<{ lanes: Snapshot["lanes"]; scenarios: Scenario[] }>(path.join(studioRoot, "review", "scenarios.json"), { lanes: [], scenarios: [] });
  // Review notes and the scenario links into them belong to the local editor.
  if (audience === "public") {
    for (const scenario of flow.scenarios) {
      for (const row of scenario.rows) delete row.issue;
    }
  }
  // No absolute path goes in: a snapshot can be published.
  return {
    commit: git(repoRoot, ["rev-parse", "HEAD"])?.trim() || null,
    repoUrl: repoUrlOf(repoRoot),
    branch: (git(repoRoot, ["rev-parse", "--abbrev-ref", "HEAD"]) ?? "").trim() || "unknown",
    baseRef,
    baseOk,
    generatedAt: new Date().toISOString(),
    groups,
    docs,
    evals: readEvals(repoRoot),
    issues: audience === "local" ? readJson<Issue[]>(path.join(studioRoot, "review", "issues.json"), []) : undefined,
    lanes: flow.lanes,
    scenarios: flow.scenarios,
  };
}
