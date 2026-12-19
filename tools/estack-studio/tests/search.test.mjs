import assert from "node:assert/strict";
import test from "node:test";
import { indexSkills, searchSkills } from "../src/lib/search.ts";

const index = indexSkills([
  { title: "factory", group: "entry", text: "# Factory\n\nReady to ship.\n\n## Ship a change" },
  { title: "airship", group: "other", text: "# Airship" },
  { title: "ship-it", group: "other", text: "# Ship-it" },
  { title: "ship", group: "entry", text: "---\nname: ship\ndescription: Open a **PR**\n---\n# Ship" },
]);

test("skill names rank before headings and prose, without duplicate title headings", () => {
  assert.deepEqual(
    searchSkills(index, " SHIP ").map(({ doc, line }) => [doc.title, line]),
    [
      ["ship", undefined],
      ["ship-it", undefined],
      ["airship", undefined],
      ["factory", 5],
      ["factory", 3],
    ],
  );
});

test("search matches visible descriptions and keeps their original source anchor", () => {
  assert.deepEqual(
    searchSkills(index, "open a pr").map(({ text, line }) => [text, line]),
    [["Open a PR", 1]],
  );
  assert.equal(searchSkills(index, "name: ship").length, 0);
});

test("blank search keeps library order and a missing term returns no matches", () => {
  assert.deepEqual(
    searchSkills(index, " ").map(({ doc }) => doc.title),
    ["factory", "airship", "ship-it", "ship"],
  );
  assert.deepEqual(searchSkills(index, "no such skill"), []);
});
