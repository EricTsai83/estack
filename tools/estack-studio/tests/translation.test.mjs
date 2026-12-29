import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createLimitStore, translationLimit } from "../plugin/translation-limit.mjs";
import { handleTranslation, translate } from "../plugin/translate.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const lines = readFileSync(new URL("../../../skills/factory/SKILL.md", import.meta.url), "utf8").split("\n");
const line = lines.findIndex(s => s.includes("Merge only when the user asked.")) + 1;
assert.ok(line > 0);
const input = { doc: "factory", start: line, end: line, language: "zh-TW" };

test("a playbook translation uses the published playbook", async () => {
  const [status] = await translate({ ...input, doc: "playbook:feature", start: 1, end: 1 }, root, "key",
    async (_, init) => {
      assert.match(JSON.parse(init.body).contents[0].parts[0].text, /Feature/);
      return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "功能" }] } }] });
    });
  assert.equal(status, 200);
});

test("missing key, unknown language or unpublished passage never calls the provider", async () => {
  let calls = 0;
  const model = async () => { calls++; throw new Error(); };
  for (const [change, key, status] of [
    [{}, "", 503], [{ doc: "../../private" }, "key", 400],
    [{ doc: "playbook:../private" }, "key", 400],
    [{ language: "invented" }, "key", 400], [{ start: 0 }, "key", 400],
    [{ end: lines.length + 1 }, "key", 400],
  ]) assert.equal((await translate({ ...input, ...change }, root, key, model))[0], status);
  assert.equal(calls, 0);
  assert.equal((await translate(input, root, ""))[1].retryable, false);
});

test("quota, revoked credentials, timeout and incomplete responses are recoverable", async () => {
  for (const upstream of [429, 401, 403, 503]) {
    const [code, body] = await translate(input, root, "key", async () => new Response("", { status: upstream }));
    if (upstream !== 429) assert.equal(body.retryable, upstream === 503);
    assert.equal(code, upstream === 429 ? 429 : 503);
  }
  for (const model of [
    async () => { throw new Error("timeout"); },
    async () => Response.json({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "partial" }] } }] }),
    async () => Response.json({ candidates: [] }),
  ]) assert.equal((await translate(input, root, "key", model))[0], 503);
});

test("only approved source reaches Flash-Lite and inline code survives the translation", async () => {
  const [status, result] = await translate({ ...input, text: "arbitrary client prompt" }, root, "key", async (url, init) => {
    assert.match(url, /gemini-3\.5-flash-lite:generateContent$/);
    const { contents } = JSON.parse(init.body);
    const source = contents[0].parts[0].text;
    assert.match(source, /Merge only when the user asked/);
    assert.doesNotMatch(source, /arbitrary client prompt/);
    assert.match(source, /⟦CODE_1⟧/);
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "使用 ⟦CODE_1⟧。" }] } }] });
  });
  assert.equal(status, 200);
  assert.equal(result.text, "使用 `ship`。");
  assert.equal(result.source, lines[line - 1].trim());
});

test("batch response binds translations to their IDs, independent of response order", async () => {
  const heading = lines.findIndex(s => s.startsWith("# ")) + 1;
  const passages = [{ start: line, end: line }, { start: heading, end: heading }];
  const batch = { doc: input.doc, language: input.language, passages };
  const response = obj => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(obj) }] } }] });
  const [status, result] = await translate(batch, root, "key", async (_, init) => {
    const request = JSON.parse(init.body);
    const parts = JSON.parse(request.contents[0].parts[0].text);
    assert.match(parts[0], /⟦CODE_1⟧/);
    assert.equal(request.generationConfig.responseMimeType, "application/json");
    return response({ 1: "標題", 0: "使用 ⟦CODE_1⟧。" });
  });
  assert.equal(status, 200);
  assert.deepEqual(result.translations, [
    { source: lines[line - 1].trim(), text: "使用 `ship`。" },
    { source: lines[heading - 1].trim(), text: "標題" },
  ]);
  for (const invalid of [{ 0: "缺少第二段" }, { 0: "漏了程式碼", 1: "標題" }]) {
    assert.equal((await translate(batch, root, "key", async () => response(invalid)))[0], 503);
  }
  for (const passages of [[], Array(25).fill(batch.passages[0]), [null]]) {
    assert.equal((await translate({ ...batch, passages }, root, "", async () => assert.fail()))[0], 400);
  }
});

test("a daily free tier violation takes precedence over a short retry hint across DST", async () => {
  for (const [start, reset] of [
    ["2026-12-19T10:00Z", "2026-12-20T08:00Z"],
    ["2026-03-08T08:00Z", "2026-03-09T07:00Z"],
    ["2026-11-01T07:00Z", "2026-11-02T08:00Z"],
  ]) {
    const response = Response.json({ error: { details: [
      { violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] },
      { retryDelay: "20s" },
    ] } }, { status: 429 });
    assert.deepEqual(await translationLimit(response, Date.parse(start)), {
      kind: "daily", retryAt: Date.parse(reset),
    });
  }
});

test("minute limits respect provider retry hints without leaking upstream details", async () => {
  const now = Date.parse("2026-12-19T10:00Z");
  for (const [header, seconds] of [["12", 16], ["90", 90], ["Sat, 19 Dec 2026 10:02:00 GMT", 120]]) {
    const response = Response.json({ error: { message: "private", details: [
      { violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] },
      { retryDelay: "15.2s" },
    ] } }, { status: 429, headers: { "Retry-After": header } });
    assert.deepEqual(await translationLimit(response, now), { kind: "rate", retryAt: now + seconds * 1000 });
  }
});

test("readers share the cooldown and no request reaches Gemini until expiry", async t => {
  const now = Date.parse("2026-12-19T10:00Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  const cache = new Map();
  const first = createLimitStore(cache);
  const second = createLimitStore(cache);
  const model = t.mock.method(globalThis, "fetch", async () => new Response("", { status: 429 }));
  async function request(store, method) {
    const req = { method, headers: { "content-type": "application/json" }, body: input };
    const headers = {};
    const res = { setHeader(k, v) { headers[k] = v; }, end(data) { this.data = JSON.parse(data); } };
    await handleTranslation(req, res, root, "key", store);
    return [res.statusCode, res.data, headers["Retry-After"]];
  }
  const limit = { kind: "rate", retryAt: now + 60000 };
  assert.deepEqual(await request(first, "POST"), [429, { error: "quota", limit }, "60"]);
  t.mock.timers.tick(40000);
  assert.deepEqual(await request(second, "GET"), [200, { limit }, undefined]);
  assert.deepEqual(await request(second, "POST"), [429, { error: "quota", limit }, "20"]);
  assert.equal(model.mock.callCount(), 1);
  t.mock.timers.tick(20000);
  assert.deepEqual(await request(second, "GET"), [200, { limit: null }, undefined]);
  await request(second, "POST");
  assert.equal(model.mock.callCount(), 2);
});
