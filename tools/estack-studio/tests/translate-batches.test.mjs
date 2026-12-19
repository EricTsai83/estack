import assert from "node:assert/strict";
import test from "node:test";
import { translateBatches } from "../src/lib/translate-batches.ts";

function reader(t, responses, count = 1) {
  const controller = new AbortController();
  const requests = [], waits = [], completed = [], delays = [];
  const batches = Array.from({ length: count }, (_, i) => [
    { start: i + 1, end: i + 1, source: String(i + 1), key: String(i + 1) },
  ]);
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const line = JSON.parse(body).passages[0].start;
    requests.push(line);
    const status = responses.shift();
    if (status instanceof Error) throw status;
    if (status instanceof Response) return status;
    return Response.json({ translations: [{ source: String(line), text: "譯文" }] }, { status: status ?? 500 });
  });
  t.mock.method(globalThis, "setTimeout", (fn, ms) => {
    delays.push(ms);
    queueMicrotask(fn);
  });
  const options = {
    doc: "ship", language: "zh-TW", batches, signal: controller.signal,
    onBatch(batch, texts) { completed.push([batch[0].start, ...texts]); },
    onWait(reason) { waits.push(reason); },
  };
  return { options, controller, requests, waits, completed, delays };
}

test("transient errors recover without re-requesting completed passages", async t => {
  const r = reader(t, [200, 503, new Error("network"), 200, 200], 3);
  assert.equal(await translateBatches(r.options), undefined);
  assert.deepEqual(r.requests, [1, 2, 2, 3, 2]);
  assert.deepEqual(r.delays, [2000, 5000]);
  assert.deepEqual(r.completed, [[1, "譯文"], [3, "譯文"], [2, "譯文"]]);
});

test("a persistent outage pauses even with many batches left", async t => {
  const r = reader(t, Array(20).fill(503), 20);
  assert.equal(await translateBatches(r.options), "unavailable");
  assert.deepEqual(r.delays, [2000, 5000, 10000, 20000, 30000]);
  assert.equal(r.requests.length, 6);
  assert.equal(r.completed.length, 0);
});

test("a 429 immediately stops the queue without retrying or dropping completed work", async t => {
  const limit = { kind: "daily", retryAt: Date.now() + 3600000 };
  const r = reader(t, [200, Response.json({ limit }, { status: 429 }), 200], 3);
  assert.deepEqual(await translateBatches(r.options), limit);
  assert.deepEqual(r.delays, []);
  assert.deepEqual(r.waits, []);
  assert.deepEqual(r.requests, [1, 2]);
  assert.deepEqual(r.completed, [[1, "譯文"]]);
});

test("a bare 429 also disables translation without a retry", async t => {
  const r = reader(t, [new Response("", { status: 429 }), 200]);
  const now = Date.now();
  const result = await translateBatches(r.options);
  assert.equal(result.kind, "rate");
  assert.ok(result.retryAt >= now + 60000);
  assert.deepEqual(r.requests, [1]);
  assert.deepEqual(r.delays, []);
});

test("invalid translations never reach the reader, permanent errors stop immediately", async t => {
  const mismatch = Response.json({ translations: [{ source: "wrong", text: "譯文" }] });
  const permanent = Response.json({ error: "unavailable", retryable: false }, { status: 503 });
  const r = reader(t, [mismatch, permanent], 2);
  assert.equal(await translateBatches(r.options), "unavailable");
  assert.deepEqual(r.requests, [1, 1]);
  assert.deepEqual(r.delays, [2000]);
  assert.deepEqual(r.completed, []);
});

test("leaving during backoff cancels the timer and any future requests", async t => {
  const r = reader(t, [503, 200]);
  globalThis.setTimeout.mock.restore();
  r.options.onWait = () => queueMicrotask(() => r.controller.abort());
  const cancel = t.mock.method(globalThis, "clearTimeout");
  await translateBatches(r.options);
  assert.equal(cancel.mock.callCount(), 1);
  assert.deepEqual(r.requests, [1]);
  assert.deepEqual(r.completed, []);
});

test("a late response from a previous language cannot publish progress", async t => {
  const r = reader(t, [200, 200], 2);
  const pending = translateBatches(r.options);
  r.controller.abort();
  await pending;
  assert.deepEqual(r.requests, [1]);
  assert.deepEqual(r.completed, []);
  assert.deepEqual(r.waits, []);
});

test("a single difficult batch also stops after five retries", async t => {
  const r = reader(t, [503, 503, 200, 503, 503, 503, 503, 200], 2);
  assert.equal(await translateBatches(r.options), "unavailable");
  assert.deepEqual(r.requests, [1, 1, 2, 1, 1, 1, 1]);
  assert.deepEqual(r.completed, [[2, "譯文"]]);
});
