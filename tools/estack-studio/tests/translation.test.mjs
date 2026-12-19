import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { translate } from "../plugin/translate.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const lines = readFileSync(new URL("../../../skills/factory/SKILL.md", import.meta.url), "utf8").split("\n");
const line = lines.findIndex(s => s.includes("Merge only when the user asked.")) + 1;
assert.ok(line > 0);
const input = { doc: "factory", start: line, end: line, language: "zh-TW" };

test("missing key, unknown language or unpublished passage never calls the provider", async () => {
  let calls = 0;
  const model = async () => { calls++; throw new Error(); };
  for (const [change, key, status] of [
    [{}, "", 503], [{ doc: "../../private" }, "key", 400],
    [{ language: "invented" }, "key", 400], [{ start: 0 }, "key", 400],
    [{ end: lines.length + 1 }, "key", 400],
  ]) assert.equal((await translate({ ...input, ...change }, root, key, model))[0], status);
  assert.equal(calls, 0);
});

test("quota, revoked credentials, timeout and incomplete responses are recoverable", async () => {
  for (const upstream of [429, 401, 403, 503]) {
    const [code] = await translate(input, root, "key", async () => new Response("", { status: upstream }));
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
