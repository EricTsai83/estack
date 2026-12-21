// PR evidence check, run by .github/workflows/pr-evidence.yml.
// Reads the pull request's description from PR_BODY and fails, naming each gap, when it lacks
// the sections of .github/pull_request_template.md: Skills, Checks, Risk, Not verified.
// Locally: PR_BODY="$(gh pr view <n> --json body -q .body)" node .github/scripts/pr-evidence.mjs
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const SECTIONS = ["Skills", "Checks", "Risk", "Not verified"];

// A separator before the reason: "skipped — no data shape changes", "Risk: low, docs only".
const REASON = /^\s*(?:—|–|-|:|,)\s*(\S.*)$/;

// The text under "## <name>", up to the next "## " heading; undefined when the heading is absent.
function section(body, name) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim().toLowerCase() === `## ${name.toLowerCase()}`);
  if (start < 0) return undefined;
  const end = lines.findIndex((line, index) => index > start && /^##\s/.test(line.trim()));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

const meaningful = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);

// Each problem with the description, worded so the author can fix it; empty when it carries the evidence.
export function evidenceProblems(rawBody) {
  const body = (rawBody ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const problems = [];
  const hints = {
    Skills: 'list the skills used and what each decided, or write "none"',
    Checks: "list each check run on the final revision and its result",
    Risk: 'write "Risk: low|medium|high — <why>"',
    "Not verified": 'list what still lacks proof and why, or write "none"',
  };
  for (const name of SECTIONS) {
    const text = section(body, name);
    if (text === undefined) problems.push(`missing the "## ${name}" section`);
    else if (meaningful(text).length === 0) problems.push(`${name}: ${hints[name]}`);
  }
  for (const line of meaningful(section(body, "Skills") ?? "")) {
    const skip = /\bskipped\b(.*)$/i.exec(line);
    if (skip && !REASON.test(skip[1] ?? "")) {
      problems.push(`Skills: "${line.replace(/^[-*]\s*/, "")}" is skipped without a reason (write "skipped — <why>")`);
    }
  }
  const risk = section(body, "Risk");
  if (risk !== undefined && meaningful(risk).length > 0) {
    const line = meaningful(risk).find((text) => /^[-*]?\s*risk:/i.test(text)) ?? "";
    const answer = line.replace(/^[-*]?\s*risk:\s*/i, "").trim();
    const level = /^(low|medium|high)\b/i.exec(answer)?.[1];
    if (!level || !REASON.test(answer.slice(level.length))) {
      problems.push('Risk: write "Risk: low|medium|high — <why>", for example "Risk: medium — changes the saved settings format, old files still read"');
    }
  }
  return problems;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = evidenceProblems(process.env.PR_BODY);
  const report = problems.length === 0
    ? "The description carries the evidence the PR template asks for."
    : ["The description is missing evidence the PR template asks for (.github/pull_request_template.md):", "",
      ...problems.map((problem) => `- ${problem}`), "", "Edit the description; this check runs again on its own."].join("\n");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
