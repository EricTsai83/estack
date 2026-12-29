import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { buildSnapshot } from "../plugin/snapshot.ts";
import { compatibilityFor } from "../src/lib/compatibility.ts";
import { extractHandoffs } from "../src/lib/handoffs.ts";
import { currentDocKey, currentNotes } from "../src/lib/store.ts";
import { buildPrompt, resolveNote } from "../src/lib/prompt.ts";
import { locate, parseBlocks, unitsOf } from "../src/lib/markdown.ts";

const studio = path.resolve(import.meta.dirname, "..");
const repo = path.resolve(studio, "../..");
const published = buildSnapshot(repo, studio);

test("Factory opens four playbooks, each calling the same skills available directly", () => {
  const edges = extractHandoffs(published.docs, "text");
  const targets = (key, kind) => [...new Set(edges.get(key)
    .filter(h => h.kind === kind).map(h => h.target))].sort();
  const routes = {
    "bug-fix": ["diagnose-locally", "architect", "statechart"],
    experiment: ["prototype"],
    feature: ["prototype", "architect", "statechart"],
    refactor: ["architect"],
  };
  assert.deepEqual(targets("factory", "playbook"), Object.keys(routes).map(name => `playbook:${name}`));
  const shared = published.docs.filter(d => d.group === "shared");
  assert.deepEqual(shared.map(d => d.key).sort(), [...new Set(Object.values(routes).flat())].sort());
  for (const skill of shared) {
    assert.equal(skill.path, `skills/${skill.key}/SKILL.md`);
    assert.equal(published.docs.filter(d => d.title === skill.title).length, 1);
  }
  for (const [route, expected] of Object.entries(routes)) {
    const calls = edges.get(`playbook:${route}`).filter(h => h.kind === "call" && h.target !== "prove-it");
    assert.deepEqual(calls.map(h => h.target), expected, route);
  }
  assert.deepEqual(targets("architect", "call"), ["statechart"]);
});

test("old notes and bookmarks open the same skill that Factory calls", () => {
  const docs = new Map(published.docs.map(doc => [doc.key, doc]));
  const previous = { id: "1", doc: "station:architect", line: 11, endLine: 11, quote: "Sketch two shapes", comment: "Clarify" };
  const [note] = currentNotes([previous]);
  assert.equal(currentDocKey(previous.doc), "architect");
  assert.equal(note.doc, "architect");
  assert.ok(resolveNote(note, docs));
  assert.deepEqual(currentNotes([note]), [note]);
  assert.equal(currentDocKey("playbook:feature"), "playbook:feature");
  const prompt = buildPrompt({ annotations: [note], docs, handoffs: extractHandoffs(published.docs, "text"), evals: published.evals });
  assert.match(prompt, /skills\/architect\/SKILL.md/);
  assert.match(prompt, /playbooks\/feature.md/);
  assert.doesNotMatch(prompt, /sync-stations/);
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
