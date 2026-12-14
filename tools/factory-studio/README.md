# Factory Studio

A local page for reading and changing estack's skills. It never edits a skill
itself: you annotate the text, it writes a prompt, and an agent makes the edit.
The skill files stay the only source of truth, and the page reloads when they
change.

```sh
cd tools/factory-studio
npm install
npm run dev          # http://127.0.0.1:5178
```

## Views

- **原文**: a skill as rendered Markdown. Each handoff (`call the Skill tool
  with …`, `read stations/….md`) opens inline into the skill it hands to, so a
  chain reads top to bottom on one page. Lines that differ from the base ref are
  marked; "誰會走到這裡" lists every place that hands off to this skill.
- **呼叫大綱**: one call tree per skill, grouped by section, each node linked to
  the line that names it.
- **情境流程**: hand-written scenarios as swimlanes (you, entry skill,
  `factory`, station, exit skill). Edit `review/scenarios.json`.
- **變更**: a line diff against the base ref (`main` by default, set in the top
  bar), plus which handoffs were added or removed.

Handoffs are read from the skills' own wording by `src/lib/handoffs.ts`. When a
new phrasing is not picked up, extend the patterns there.

## Annotate, then prompt

1. Select any text in 原文 and press 評論這段. Notes are anchored by the quoted
   text, not the line number, so they survive edits above them.
2. Or open Review 問題 (`review/issues.json`) and add an issue as a note.
3. Press 產生 prompt. The prompt lists each note with its file and line, the
   handoffs into and out of that text, and the eval cases whose tags match.
4. Copy it, or save it to `.studio/requests/` and copy a one-line prompt that
   points at the file. Paste it into an agent thread.
5. When the agent edits a skill, the page updates. A note whose quote is gone
   shows 原文已改; clear those once you have checked the result.

Notes and saved prompts live in `.studio/`, which is not committed.

## Static export

```sh
npm run export [-- <base-ref>]   # dist-static/factory-studio.html
```

One self-contained HTML file with the current skills inlined, for reading
without a server. Notes in that file are kept in the browser's local storage.
