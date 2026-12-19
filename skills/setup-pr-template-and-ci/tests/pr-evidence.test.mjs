// node --test skills/setup-pr-template-and-ci/tests/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { evidenceProblems } from "../assets/pr-evidence.mjs";

const filled = `My saved layout was lost on restart. Now it is written before quit.

## Skills

- diagnose-locally: the save ran after the window closed
- design-apis-and-types: skipped — no data shape changes

## Checks

- npm test -- layout: passed

## Risk

- Risk: medium — changes when settings are written

## Not verified

none
`;

test("a filled description passes", () => {
  assert.deepEqual(evidenceProblems(filled), []);
});

test("the untouched template fails on every section", () => {
  const template = readFileSync(new URL("../assets/pull_request_template.md", import.meta.url), "utf8");
  const problems = evidenceProblems(template);
  assert.equal(problems.length, 4, problems.join("\n"));
  assert.match(problems.join("\n"), /Risk: write/);
});

test("an empty or missing body names every missing section", () => {
  assert.equal(evidenceProblems(undefined).length, 4);
  assert.match(evidenceProblems("").join("\n"), /missing the "## Not verified" section/);
});

test("a skipped skill needs a reason", () => {
  const body = filled.replace("skipped — no data shape changes", "skipped");
  assert.match(evidenceProblems(body).join("\n"), /design-apis-and-types: skipped" is skipped without a reason/);
});

test("risk needs a level and a reason, in any common separator", () => {
  for (const ok of ["Risk: low — docs", "Risk: high: release path", "Risk: medium, touches IPC", "- Risk: low - typo"]) {
    assert.deepEqual(evidenceProblems(filled.replace("- Risk: medium — changes when settings are written", ok)), [], ok);
  }
  for (const bad of ["Risk: medium", "Risk: somewhat — eh", "low — no prefix"]) {
    assert.equal(evidenceProblems(filled.replace("- Risk: medium — changes when settings are written", bad)).length, 1, bad);
  }
});

test("headings are matched case-insensitively and comments are ignored", () => {
  const body = filled.replace("## Checks", "## checks").replace("none\n", "<!-- hint -->\nnone\n");
  assert.deepEqual(evidenceProblems(body), []);
});
