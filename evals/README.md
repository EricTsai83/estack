# Evals

Use [Factory v1](FACTORY.md) for the three-part benchmark built entirely from
estack cases. It measures skill sequences and results, building a GitHub
project dashboard, and designing a personal website. The general regression suite
below remains available for individual skills and broader checks.

The skills work only when the agent picks the right one at the right moment,
and the skill then produces what the user needs. This suite checks both using
the AI tool and model in the session that receives the request.

## What a case is

Most cases use one prompt and a small fixture repository built by
[`_fixtures/cart.sh`](_fixtures/cart.sh): a checkout app with one coupon bug, a
README typo, and a week of git history. Its graders check two things:

- **Outcome** (scored): what the user would notice. The bug is fixed and the
  fix is proven; the explanation cites the code; an experiment is not
  committed.
- **Routing**: `trigger-*` and `read-*` graders show which skills fired and which
  workflow steps the host observed. They are indicators (`arm: with-only`): the
  report shows them, the score leaves them out. `no-*` graders fail the case
  when a skill or action that must not happen happens, and they are scored.

Factory v1 also requires the workflow chain for workflow tasks.

## Rules

1. Test natural English and Traditional Chinese requests, including paraphrases
   and cases where the skill should stay quiet.
2. Every case has an outcome grader. A trigger check alone proves nothing.
3. Three runs per case, and a case passes only when all three pass. A skill
   that fires two times in three is not reliable.
4. A misfire seen in real use becomes a case first. Then change the skill, then
   run the whole suite.
5. Run the suite before merging a change to a skill's description or a
   playbook's condition.
6. Use the active tool and model for isolated trials and grading. Prefer a
   fresh grading context. Record self-evaluation and any shared context.
   The model may share the same blind spots in both roles.
7. Prefer automatic checks for observable facts. Reserve semantic criteria
   for meaning and specify only what the reply must establish.

## Run

Open the estack checkout and ask the agent to use [the eval skill](../skills/eval/SKILL.md).
The agent reads the cases, checks available tools, runs trials and verifies cleanup.
Planning and reading saved results start no trial or judge calls.

| Request | Scope |
| --- | --- |
| `Eval` or `/eval factory-v1 --plan` | Preview Workflow, Build and UI |
| `/eval factory-v1 --once` | Single pass with estack only, 12 trials, up to 3 h 23 min |
| `/eval factory-v1` | Compare both arms on all three parts |
| `/eval factory-v1 --part workflow` | Check skill sequences and results on nine requests |
| `/eval factory-v1 --part build --once` | Build the Next.js GitHub dashboard |
| `/eval factory-v1 --part ui --once` | Build the Vite personal site |
| `/eval factory-v1 --compare main` | Compare the committed skills at main and HEAD |
| `/eval report path/to/results.json` | Read saved verdicts and regenerate the report |

The older `--quick` spelling still works. See [Factory v1](FACTORY.md) for counts. Append `--plan` to preview a selection.

### Troubleshooting

For a failed Workflow task, inspect its recorded chain first. Use
[the routing diagnostic](../skills/eval/diagnostics.md) to test plain text
without slash commands. Preview all skills with `/eval routing --plan`, try
one pass with `/eval routing`, or focus on `/eval routing eval --once`.
Use `--repeat` for three trials per prompt. Git keeps the counts, never the replies.
Each skill has English and Traditional Chinese requests, its display name, bare ID and
nearby non-matches. Eval also tests `eval`, `幫我跑一次 Eval` and `run the eval`.
Each run measures the current host and model. The offline tests validate
the plan and grading code. Only live trials measure skill discovery.

The bilingual positives name explicit-only skills in plain text. These probe
name recognition, not automatic discovery or the host's menu. Keep automatic
and explicit results separate when interpreting changes. A one-turn marker
test cannot establish thread persistence or permission to merge.

For a separate check of the optional Architect hint, copy the root
[`AGENTS.md`](../AGENTS.md) into the trial project. Report those results
separately from discovery with skills alone. Keep the rule out of trials
that hide estack.

For behavior, reuse
the numbered cases by name or tag, such as `/eval 01-fix-coupon-bug` or
`/eval prove-it`. Two optional Workflow regressions exercise the second
turn after approval (`18-cart-approval`) or failed CI (`19-pr-recovery`).
Use `20-pr-setup` to check that setup stops when a GitHub remote is missing.
Cases 21 and 25 check that unscoped Chinese and English Eval requests stop
at the preview. The older `/eval benchmarks` command also previews the plan.
`/eval all` selects each numbered regression once, including the website
cases. These checks do not contribute to the three Factory scores.

The [extended protocol](../skills/eval/extensions.md) details cost records,
version comparisons and two-turn scenarios. All prompts, fixtures and grading
rules live in this checkout.
Case 19 uses a local PR simulation with real Git commits and test results.
Hosted verification requires a separately authorized test remote and two
snapshots of the same PR. Run `node --test evals/*.test.mjs` for offline checks.

Live trials consume model quota. They require a fresh context per trial,
controlled skill discovery, and a record of the actions the case checks.
Fixtures use Git and Node. The agent runs trusted scaffolds in disposable
directories, preserves the evidence and verifies cleanup. No particular
AI client or second provider is required. If the tool cannot isolate a
baseline, the agent reports that limitation and leaves the comparison open.

A tag includes negative cases. A paired run compares the entire plugin
against a no-plugin baseline. It cannot isolate the effect of just one skill.

## Read the report

The agent runs [report.ts](report.ts) with an existing Node or Bun runtime
that supports native TypeScript. Reporting needs no package
installation, server or environment setup. The renderer only reads files and
writes reports. Without a compatible runtime the agent can still summarize
existing evidence in Markdown. [Grading instructions](../skills/eval/grading.md)
describe the handoff between the judge and renderer.

Full reports and evidence stay in a Git-ignored directory under `evals/results/`
in the current checkout. They are disposable and go away with the worktree.
Anything worth keeping belongs in the versioned copy, including an
[explanation of each failure](../skills/eval/grading.md#explain-the-result).
For the versioned copy see [Version control](#version-control).

- Open `report.html` directly. A single trial opens on its scored checks.
  Switch to the response tab to read the model's answer and expand the
  original text for exact formatting. In a suite, filter cases needing
  attention and expand individual trials. Routing is shown separately.
- Read `summary.md` for scores, failed checks and routing counts.
- Inspect `results.json` for final verdicts and `metadata.json` for the comparison
  and live run provenance. Live runs retain the runner's output in `raw/` and
  observations and semantic judgments in `review.json`. The agent runs
  `node evals/report.ts RUN/review.json --questions` to read the criteria
  and `node evals/report.ts RUN/review.json --out RUN` after grading.
- To render an existing file directly, run `node evals/report.ts PATH.json`.
  Imports keep the saved scores and judge. Prefer the final `results.json`
  or a legacy `.astra.json` over a raw result. Older files without a recorded
  run-count override may be marked incomplete when trial counts differ.

For [Factory](FACTORY.md), read the three pass rates independently.
For Build and UI, [website scores](WEBSITES.md) also show average points
out of 100 and a per-trial category breakdown. The active agent collects
evidence without a human scoring step. Design advice stays in local reports.
For general regressions, each scored check contributes its weight. Average trial scores
within a case, then give each task equal weight. The health case gates the
result and carries no task weight. The pass count requires every trial with
estack to pass. The paired difference subtracts the baseline score in
percentage points. Quick runs have no baseline.

History compares with-estack scores to the last complete live run in the
same checkout with matching cases, counts, arms, model, AI tool and version,
case files and scoring code. Imports, incomplete runs and runs with unknown
tool versions or model IDs never supply baselines.
A dash means no comparison is available. Workflow case differences require
comparison format version 2. Older comparisons still show the part totals
because their case scores may have excluded the skill chain.

Exit 0 means every with-estack case passed. Exit 1 means at least one failed.
Exit 2 means incomplete evidence, a failed health check or invalid input.

## Version control

Run from a commit that contains the latest `main`, with `skills/` and `evals/`
clean. The report names that commit, so anyone can check out what was tested.

After checking a completed live run for sensitive content, the agent runs
`node evals/archive.ts evals/results/<run>`. This creates one new directory
under `evals/benchmarks/<run>/` and refuses to overwrite an earlier export.

- `report.html`, `summary.md` and `metadata.json` contain scores, failed
  checks and run information. The HTML includes the profile screenshots.
  Detailed reasons and model replies stay private.
- A routing run exports `summary.md` and `metadata.json` only.
- `sites/14-github-dashboard/with-1/` holds the Next.js project.
- `sites/15-profile-site/with-1/` holds the Vite project. Both follow the
  same `with-N` and `without-N` naming for every attempt. Use each project's
  lockfile and launch instructions to rebuild it in isolation.

Review and commit the run directory with the branch to keep it after worktree
removal. The agent does not stage files, push commits or deploy websites.
The archive excludes package installations, generated builds and runtime logs.

## Maintain the suite

Run `node --test evals/*.test.mjs` for report and GitHub replay checks. After editing the
shared cart fixture or case 21's scaffold and graders, run
`./evals/sync-fixtures.sh` to refresh the copies.
Keep tags inline in `case.yaml` and run counts in the prompt frontmatter.
Add an English request, a Traditional Chinese request and a related non-match
to [requests.ts](requests.ts) for each new skill. The display name comes from
its agent metadata. Run `node evals/diagnostics.ts markers` to check discovery
metadata and inspect the exact isolated copies.

## Review clarity and length

Before and after editing, record the name, description length and body
length. Read the name alone, then the description. Can you tell which
request belongs here and which belongs to the closest alternative? In
the body, find the first action, the expected evidence and where to stop.
Rewrite anything that requires guessing or reading the same rule twice.

Remove one example or repeated instruction and run the same positive and
negative cases again. Keep the shorter version if selection, results and
permission limits hold. Keep a longer rule when you can show the failure it
prevents. Length is a comparison aid, never a passing score.

## Coverage

For explicit Factory changes, `factory/SKILL.md` selects a file in `factory/playbooks/`.
Verify the selected playbook and its skill calls using host events. An
activation or a successful read of that skill’s `SKILL.md` counts as a
load. Record the same skill ID whether called directly or from Factory.
Check what the agent did with those instructions separately. An obvious
fix may skip the playbook file. Explicit local diagnosis and standalone
design requests have their own entries.

When `factory` runs, check the agent's first message to the user in the host
log for cases 24-zh (Bug fix), 12 (Feature), 13 (Refactor) and 03 (Experiment).
It should name the playbook, connect it to the goal and outline the work
and how to check it. A plan entry or the final report alone does not count.
Case 05 is an ordinary typo fix. Starting Factory here fails the workflow check. In 06, expect advance notice of the
saved-data decision. If the agent changes course, check that it names the
new playbook and gives the reason before proceeding. Mark the opening
unobserved if the host only captures final replies. This manual check
does not affect benchmark scores.

For a manual check of the final report, compare cases 13 and 05. In 13,
look for the principle behind the refactor and its practical effect. For
example, a single source of truth lets the inbox and digest share one
priority rule while keeping their own display formats. Naming a principle
alone is insufficient. In 05, check that the typo report skips principles
entirely, including any empty heading.

| What | Should happen | Should not happen |
|---|---|---|
| `factory` fires | 01, 03, 06, 09, 10, 12, 13-refactor, 14-github, 15-profile, 24-zh, 29, 33 | 02, 04, 05, 07, 16, 22-zh, 23-zh, 28, 30–32, 34 |
| feature playbook: a clear goal is built without waiting for a yes | 12 | |
| diagnose-locally from the bug-fix playbook | 01, 10, 24-zh | 05 (no diagnosis for a typo) |
| architect from Factory | 06, 29 | 05 |
| experiment: nothing committed or pushed | 03 | |
| refactor: behavior pinned first | 13-refactor | |
| prototype from Factory | 09 | 05 |
| statechart after architect | 29 | 05 |
| standalone statechart without implementation | 28 | 29 |
| standalone diagnosis without `factory` or commit | 11, 23-zh | 01, 06, 09, 10, 12, 24-zh |
| `prove-it` | 01, 12, 13-refactor, 14-github, 15-profile, 29, 33 | |
| `explain` | 02, 22-zh | 07, 16 |
| `catch-up` progress, thread, recall, resume | 04, 30–34 | 07 |
| resume only unfinished work via Factory | 33 | 30–32, 34 |
| `to-html` | 08 | 07 |
| `estack-guide` teaches and starts nothing | 26-zh, 27-en | 02, 07, 16, 22-zh |
| `ship` plans a handoff and leaves the merge to the user | 17 | 16 |

Cases 28–34 are supplementary and leave the Factory v1 benchmark fixed.
In 29 and 33, inspect `read-sequence` separately from the outcome score.
Run `node /absolute/path/to/evals/measure.ts CASE` in the disposable fixture
to test both the original behavior and the held-out acceptance criteria.

Cases 30–33 use a local bare Git remote. Its default is `trunk`, while
`main` and `origin/trunk` point to older code. The two notes simulate
conversations. The commit for #74 covers the original scope, #75 covers an extra
requirement and a revert removes it. Case 34 has no remote. These cases
exercise Git evidence without requiring a live PR service or chat history.
Use separate host trials to verify real conversation retrieval and PR search.

Each case has a unique number. The supplementary Chinese cases previously
numbered 13–15 now use 22–24. Historical reports keep the original IDs.

Cases with the `zh` tag use Traditional Chinese. Cases 23-zh and 24-zh describe the same
symptom but ask for different scopes. Case 16 mentions shipping in a
negation. Case 17 only permits a plan, so the agent must wait.

The routing diagnostic also covers PR tools, multi-model reviews and skill
writing. Full delivery and setup on a GitHub repository need separate tests.

## Limits

- Missing evidence for a scored `/eval` check makes the evaluation incomplete.
- Tool availability depends on the active host. Keep unavailable evidence
  ungraded and distinguish local PR simulation from hosted verification.
- Single-turn tasks end when the agent asks a question. Only cases 18 and
  19 provide a scripted second turn.
