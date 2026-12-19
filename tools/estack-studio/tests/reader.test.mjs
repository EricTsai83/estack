import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { buildSnapshot } from "../plugin/snapshot.ts";
import { compatibilityFor } from "../src/lib/compatibility.ts";

const studio = path.resolve(import.meta.dirname, "..");
const repo = path.resolve(studio, "../..");
const published = buildSnapshot(repo, studio);

test("the public reader keeps scenarios and evals without local review data", () => {
  const local = buildSnapshot(repo, studio, "main", "local");
  assert.ok(local.issues.length);
  assert.ok(local.scenarios.some(s => s.rows.some(row => row.issue)));
  assert.equal(published.issues, undefined);
  assert.deepEqual(published.scenarios, local.scenarios.map(s => ({
    ...s, rows: s.rows.map(({ issue, ...row }) => row),
  })));
  assert.ok(published.evals.length);
  assert.deepEqual(published.evals, local.evals);
});

test("every standalone skill has compatibility requirements, with no guesses for other files", () => {
  for (const doc of published.docs) {
    const en = compatibilityFor(doc.key);
    if (doc.kind === "station") {
      assert.equal(en, undefined, doc.key);
      continue;
    }
    assert.ok(en?.label && en.detail, doc.key);
  }
  assert.equal(compatibilityFor("unknown-skill"), undefined);
  assert.equal(compatibilityFor("explain").label, "Universal");
  assert.equal(compatibilityFor("file-pr").label, "Tool required");
  assert.equal(compatibilityFor("ship").label, "T3 Code");
});
