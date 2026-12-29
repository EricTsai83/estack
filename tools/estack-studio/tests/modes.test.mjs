import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { buildSnapshot } from "../plugin/snapshot.ts";
import { hints, isExplicit, ordinary, simulate } from "../src/lib/modes.ts";

test("every published skill has a usage example and the intended activation policy", () => {
  const dir = resolve(import.meta.dirname, "..");
  const docs = buildSnapshot(resolve(dir, "../.."), dir).docs.filter(d => d.kind === "skill");
  assert.deepEqual(docs.map(d => d.key).sort(), Object.keys(hints).sort());
  for (const d of docs) assert.ok(hints[d.key].every(s => s.trim()), d.key);
  assert.deepEqual(docs.filter(d => !isExplicit(d.text)).map(d => d.key).sort(),
    ["architect", "catch-up", "diagnose-locally", "estack-guide", "explain", "prototype", "prove-it", "statechart"]);
});

test("Factory survives questions and one-off Ship without inheriting merge permission", () => {
  const enabled = simulate(ordinary, "on").next;
  assert.equal(simulate(enabled, "fix").route, "pr");
  for (const [action, route] of [["ask", "answer"], ["once", "ship"], ["local", "local"]]) {
    const task = simulate(enabled, action);
    assert.equal(task.route, route);
    assert.deepEqual(task.next, enabled);
    assert.equal(task.defaultRoute, "pr");
  }
  assert.deepEqual(simulate(ordinary, "once").next, ordinary);
  assert.equal(simulate(ordinary, "fix").route, "ordinary");
});

test("task limits override standing Ship and only a thread switch clears the grant", () => {
  for (const factory of [true, false]) {
    const thread = simulate({ factory, ship: false }, "all").next;
    assert.equal(simulate(thread, "fix").route, "ship");
    for (const action of ["local", "pr", "hold", "ask"]) {
      const task = simulate(thread, action);
      assert.equal(task.route, action === "ask" ? "answer" : action);
      assert.equal(task.defaultRoute, "ship");
    }
    assert.deepEqual(simulate(thread, "stop").next, { factory, ship: false });
    for (const action of ["off", "new"]) assert.deepEqual(simulate(thread, action).next, ordinary);
  }
});
