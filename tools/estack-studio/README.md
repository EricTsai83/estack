# estack Studio

A page for reading and changing estack's skills. It never edits a skill
itself: you annotate the text, it writes a prompt, and an agent makes the edit.
The skill files stay the only source of truth, and the local page reloads when
they change.

Run the Studio locally:

```sh
cd tools/estack-studio
npm install
npm run dev          # http://127.0.0.1:5178
```

## Reading a skill

In the skill map, select a connection to preview its source sentence. For repeated
calls, select a line number to compare the conditions. Jump to the passage
or open the linked skill. The Map and List controls switch how you browse
the same connections. Press ⌘K, Ctrl+K, or / to find a skill or passage.
On smaller screens, use Sections to jump to a heading or return to the map.
Open Notes to review issues and compose a prompt alongside the source.

## Views

- **Skills** renders each skill as Markdown. Click a linked skill name to
  preview it in a separate pane. Follow another handoff there and use Back
  to return to the same passage. The close button and Escape return to the
  original document at the same scroll position. Open skill navigates to the
  previewed file. Lines that differ from the base ref are
  marked with a bar in the margin, and the badge beside the title explains the
  bar; "Called by" lists every place that hands
  off to this skill. A generated station skill links to the station file it is
  made from, and a note on it moves to the matching passage there (and still
  shows on the copy); a passage the generator rewrote moves as a whole, and
  text only the generator adds stays put, with a pointer to
  `scripts/sync-stations.py`.
- **Call outline**: one call tree per skill, grouped by section, each node linked to
  the line that names it.
- **Scenarios**: hand-written scenarios as swimlanes (you, entry skill,
  `fix-bugs-or-build-features`, station, exit skill); arrows point to the lane that takes over.
  Edit `review/scenarios.json`; a row's `quote` makes its card open at that
  passage. Any text shown on the page (in this file and in `review/issues.json`)
  can be a plain string or `{ "zh": "…", "en": "…" }`.
- **Changes**: a line diff against the base ref (`main` by default, set in the branch
  menu), plus which handoffs were added, removed, or reworded.

Following a link pushes a history entry: Back in the top bar, or the browser's
back button, returns to where you were. The address names the place
(`#/read/fix-bugs-or-build-features`, `#/read/station:diagnose-locally/L42` after a jump to a line,
`#/outline`), so a copied link opens at the same file and passage.

Handoffs are read from the skills' own wording by `src/lib/handoffs.ts`. When a
new phrasing is not picked up, extend the patterns there.

## Annotate, then prompt

1. Select any text in Skills with the mouse and press Comment or <kbd>C</kbd>.
   From the keyboard, <kbd>J</kbd> / <kbd>K</kbd> move between passages,
   including those in the preview, and <kbd>C</kbd> comments on
   the whole focused passage. Skip to content and Skip to notes, the first Tab stops, get
   you to the text and the notes panel, and a jump from another view lands on its passage. A note keeps the
   quoted text and the line it came from: the quote must still be in the file,
   and the line picks between repeats, so notes survive edits above them. The
   count beside an annotated passage opens its note, as does <kbd>Enter</kbd>
   on the focused passage; when a passage has several notes, each press opens
   the next one. On a generated station copy, a selection that mixes
   generator text with station text is refused before you comment.
2. Or open Issues (`review/issues.json`) and add an issue as a note; an
   issue with no anchor becomes a note about the design as a whole.
3. Press Generate prompt. The prompt lists each note with its file and line, the
   handoffs out of that text and into its section, the callers of each file
   once, and the eval cases whose tags match (all of them when a note is about
   the whole design). A typed draft is saved and included unless its text is
   gone; empty notes and notes whose text is gone are left out.
4. Copy it, or save it to `.studio/requests/` and copy a one-line prompt that
   points at the file. Paste it into an agent thread.
5. When the agent edits a skill, the page updates. A note whose quote is gone
   shows Source changed; clear those once you have checked the result.

Notes and saved prompts live in `.studio/`, which is not committed (in a
static export, notes stay in that browser and the page does not update). The panel
shows when a save fails, with a retry. Two open tabs do not overwrite each
other: a save based on an older version merges the other tab's notes first. Deleted notes and a discarded draft can
be restored for a few seconds (Undo, or <kbd>⌘</kbd>/<kbd>Ctrl</kbd>+<kbd>Z</kbd>
outside a text field, newest first); Esc only closes an empty draft, and the page asks before
a reload drops a typed one.
Below 1000px the notes panel becomes a sheet at the bottom of the screen.
The sun or moon button switches between light and dark. Studio follows
the system setting until you choose a theme. The interface and generated
prompt are always in English. Translation applies only to skill content
and is available independently in the reader and preview.

## Static export

```sh
npm run export [-- <base-ref>]   # dist-static/estack-studio.html
```

One self-contained HTML file with the current skills inlined, for reading
without a server. Notes in that file are kept in the browser's local storage.
The branch menu shows the commit it was read at, and a prompt made from it names
that commit, so the agent checks each quote against its own checkout first. The
prompt can be copied or downloaded as a `.md` file; there is no server to save
it to. The Changes view and its marks are left out when nothing differs from
the base. The snapshot holds no local paths, so it can be published.


## Hosted Studio on Vercel

Import the repository with its **root directory set to the repository root**.
The root `vercel.json` builds an English snapshot for the reader and packages
`/api/translate` as a Node.js Function. Use Node.js 24 or later for the build.
Hosted notes stay in the reader's browser, as in the static export.

Enable Web Analytics in the Vercel project's **Analytics** tab before deploying.
Only `npm run build:vercel` includes the analytics script loader. Local development
and standalone HTML exports omit it.

For on-demand translations, add `GEMINI_API_KEY` in the Vercel project's
**Settings → Environment Variables**, mark it Sensitive, and redeploy the
environment where you set it. For local development, set that variable in the
shell that starts Vite. The reader works with the variable unset.

Choose a target language and press **Translate document** to translate the open
Skill or station. Headings, descriptions, paragraphs, lists and tables appear
as each batch finishes. Code stays in English. The reader stores successful
translations in this browser by source content, language and model. **Show
English** immediately restores the original. Switching back, even after a
reload, requests only missing translations.

The progress bar counts completed passages, including cached ones. The reader
waits 2, 5, 10, 20 and 30 seconds between consecutive transient errors. After
two unsuccessful attempts on a batch it moves that batch behind the others.
A successful batch resets the delay. Switching documents or languages or
choosing **Show English** cancels pending requests and timers.

A 429 stops the queue immediately. Translation stays disabled until the
provider's retry deadline (one minute if unspecified) or the next Pacific
midnight for an identified daily quota. The controls unlock automatically.
No new translation is requested until the reader chooses to continue. Saved
translations remain accessible during the pause.

`GET /api/translate` reads the current limit without contacting Gemini.
The function also checks it before each POST. The deadline and limit type
are shared across tabs via local storage and across function instances via
Vercel's regional Runtime Cache. If the cache is unavailable the server
retains the limit in the current process.

If the service stays unavailable, completed translations remain readable and
the remaining passages stay in English. **Resume translation** picks up from
the browser cache. The standalone HTML export keeps its English reader.

Run the translation checks with `node --test tools/estack-studio/tests/*.test.mjs`
from the repository root.
