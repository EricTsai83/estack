import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { buildSnapshot } from "../plugin/snapshot.ts";
import { compatibilityFor } from "../src/lib/compatibility.ts";
import { extractHandoffs } from "../src/lib/handoffs.ts";
import { locate, parseBlocks, unitsOf } from "../src/lib/markdown.ts";

const studio = path.resolve(import.meta.dirname, "..");
const repo = path.resolve(studio, "../..");
const published = buildSnapshot(repo, studio);

test("Factory opens four playbooks, each pointing to its applicable stations", () => {
  const edges = extractHandoffs(published.docs, "text");
  const targets = (key, kind) => [...new Set(edges.get(key)
    .filter(h => h.kind === kind).map(h => h.target))].sort();
  const routes = {
    "bug-fix": ["architect", "diagnose-locally", "statechart"],
    experiment: ["prototype"],
    feature: ["architect", "prototype", "statechart"],
    refactor: ["architect"],
  };
  assert.deepEqual(targets("factory", "playbook"), Object.keys(routes).map(name => `playbook:${name}`));
  for (const [route, stations] of Object.entries(routes)) {
    const expected = stations.map(name => `station:${name}`);
    assert.deepEqual(targets(`playbook:${route}`, "station"), expected);
    for (const key of expected) assert.ok(edges.has(key), key);
  }
});

test("scenario links point to passages in the current skills", () => {
  const docs = new Map(published.docs.map(doc => [doc.key, unitsOf(parseBlocks(doc.text))]));
  for (const { id, rows } of published.scenarios) {
    for (const { doc, quote } of rows) {
      if (quote) assert.ok(locate(docs.get(doc), quote), `${id} · ${doc} · ${quote}`);
    }
  }
});

test("factory and ship own delivery, and prove-it never routes into it", () => {
  const handoffs = extractHandoffs(published.docs, "text");
  const targets = key => handoffs.get(key).map(h => h.target);
  for (const workflow of ["factory", "ship"]) {
    assert.ok(targets(workflow).includes("prove-it"), workflow);
    assert.ok(targets(workflow).includes("file-pr"), workflow);
  }
  assert.deepEqual(targets("prove-it").filter(key => ["factory", "ship", "file-pr"].includes(key)), []);
});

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
    if (doc.kind !== "skill") {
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
