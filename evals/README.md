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
- **Routing**: `trigger-*` and `read-*` graders show which skill fired and which
  station file the agent opened. They are indicators (`arm: with-only`): the
  report shows them, the score leaves them out. `no-*` graders fail the case
  when a skill or action that must not happen happens, and they are scored.

Factory v1 also requires the workflow chain for workflow tasks. The separate
Claude Code judge below requires trigger checks in the with-skills arm.

## Rules

1. Test natural English and Traditional Chinese requests, including paraphrases
   and cases where the skill should stay quiet.
2. Every case has an outcome grader. A trigger check alone proves nothing.
3. Three runs per case, and a case passes only when all three pass. A skill
   that fires two times in three is not reliable.
4. A misfire seen in real use becomes a case first. Then change the skill, then
   run the whole suite.
5. Run the suite before merging a change to a skill's description or a
   station's condition.
6. Use the active tool and model for isolated trials and for grading the
   saved replies in the original session. Record this as self-evaluation.
   The model may share the same blind spots in both roles.
7. Prefer automatic checks for observable facts. Reserve semantic criteria
   for meaning and specify only what the reply must establish.

## Run

Open the estack checkout and ask the agent to use [the eval skill](../skills/eval/SKILL.md).
The agent reads the cases, checks available tools, runs trials and verifies cleanup.
Planning and reading saved results start no trial or judge calls.

| Request | Scope |
| --- | --- |
| `/eval` | Show the suite and trial count |
| `/eval factory-v1 --plan` | Preview the three-part benchmark |
| `/eval factory-v1 --part build --quick` | One GitHub dashboard build and the environment check |
| `/eval factory-v1 --part ui --quick` | One portfolio build and the environment check |
| `/eval prove-it --plan` | Preview cases with this tag |
| `/eval fix-bugs-or-build-features --quick` | Run each tagged case once with estack |
| `/eval 01-fix-coupon-bug` | Run one case with and without estack |
| `/eval prove-it` | Compare both arms for all cases with this tag |
| `/eval all` | Compare both arms for the entire suite |
| `/eval report path/to/results.json` | Read saved verdicts and regenerate the report |

Live trials consume model quota. They require a fresh context per trial,
controlled skill discovery, and a record of the actions the case checks.
Fixtures use Git and Node. The agent runs trusted scaffolds in disposable
directories, preserves the evidence and verifies cleanup. No particular
AI client or second provider is required. If the tool cannot isolate a
baseline, the agent reports that limitation and leaves the comparison open.

A tag includes negative cases. A paired run compares the entire plugin
against a no-plugin baseline. It cannot isolate the effect of just one skill.

## Read the report

The agent runs [report.ts](report.ts) with an existing Node version that
supports TypeScript or with Bun. No package installation, Python, server or
environment setup is needed for reporting. The renderer only reads files and
writes reports. Without a compatible runtime the agent can still summarize
existing evidence in Markdown. [Grading instructions](../skills/eval/grading.md)
describe the handoff between the judge and renderer.

Full reports and evidence stay in a Git-ignored directory under `evals/results/`
in the current checkout. Removing a worktree can remove these private files.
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

Within a trial, each scored check contributes its weight. Average trial scores
within a case, then give each task equal weight. The health case gates the
result and carries no task weight. The pass count requires every trial with
estack to pass. The paired difference subtracts the baseline score in
percentage points. Quick runs have no baseline.

History compares with-estack scores to the last complete live run in the
same checkout with matching cases, counts, arms, model, AI tool and version,
case files and scoring code. Imports, incomplete runs and runs with unknown
tool versions or model IDs never supply baselines.
A dash means no comparison is available.

Exit 0 means every with-estack case passed. Exit 1 means at least one failed.
Exit 2 means incomplete evidence, a failed health check or invalid input.

## Version control

After checking a completed live run for sensitive content, the agent runs
`node evals/archive.ts evals/results/<run>`. This creates one new directory
under `evals/benchmarks/<run>/` and refuses to overwrite an earlier export.

- `report.html`, `summary.md` and `metadata.json` contain scores, failed
  checks and run information. The HTML includes the profile screenshots.
  Detailed reasons and model replies stay private.
- `sites/14-github-dashboard/with-1/` holds the Next.js project.
- `sites/15-profile-site/with-1/` holds the Vite project. Both follow the
  same `with-N` and `without-N` naming for every attempt. Use each project's
  lockfile and launch instructions to rebuild it in isolation.

Review and commit the run directory with the branch to keep it after worktree
removal. The agent does not stage files, push commits or deploy websites.
The archive excludes package installations, generated builds and runtime logs.

## Maintain the suite

Run `node --test evals/*.test.mjs` for report and GitHub replay checks. After editing the
shared fixture, run `./evals/sync-fixtures.sh` to refresh each case's scaffold.
Keep tags inline in `case.yaml` and run counts in the prompt frontmatter.

## Additional provider-specific checks

The following existing tools run separately from `/eval`. Use full case names
when selecting tasks. The Chinese cases with prefixes 13–15 use different
fixtures from the refactor, dashboard and portfolio tasks.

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

## Test skill selection

Run `python3 evals/routing.py` to test all skills three times in each language
with Claude Opus 5.5. Use `--case zh-to-html` to isolate a prompt or `--runs 1`
for a smoke test. The test copies the plugin manifest and real skill headers
into a temporary plugin. Each body returns a unique marker. Each run must
call exactly one skill and return the expected marker. This tests selection
without sending comments, opening PRs, or starting reviews. It also checks
that neither Claude nor Codex metadata blocks implicit invocation.

The prompts in [routing.py](routing.py) exercise different wording from the
descriptions. Add a pair for every new skill. Results go to `evals/results/routing.json`.

### Codex

`python3 evals/codex-routing.py` runs the Chinese prompts three times with
GPT Astra 6.3 in fresh read-only cart repositories. Use `--lang en` for
English or add `--case explain` to check a single skill. The test installs
the same marked skills under `.agents/skills`, including their Codex
metadata. It checks which bodies were read in the
command trace. Reading only the descriptions cannot pass the test.

The selection test tells Codex to stop after loading the first matching
skill. This isolates the choice, but may prompt Codex to use skills more
often than in a normal session. Run `python3 evals/codex-routing.py --unprompted`
to omit the test's `AGENTS.md` entirely. Both modes use default discovery
and check the same markers. Report their results separately. Multiple skill
bodies in a trace fail the single-skill check even if the first was correct.
Results are saved under `evals/results/codex-*.json`.

## Run the Codex workflows

Run `python3 evals/codex-workflows.py` for three runs of each English and
Traditional Chinese request. To check one pair, use
`python3 evals/codex-workflows.py --case zh-local --case en-local`.
Each run uses a fresh checkout with no remote, no project `AGENTS.md` and
the full skills in `.agents/skills`. Codex can edit the checkout. It runs
without user configuration, subagents or a skill discovery override.

The first skill body read must match the request. A workflow may read other
skills, so inspect the order in `evals/results/codex-workflows.json`
when diagnosing ambiguous requests. Each fix must also read `prove-it`,
pass an independent check that failed before the edit, and pass the project's
Node tests. Local diagnosis must leave HEAD unchanged and must not even
attempt a commit, push, PR or merge. Explanation and design
must leave the checkout clean and show the code path or two API signatures.
PR template setup must report the missing GitHub remote and leave the
checkout untouched. A general JavaScript question should leave every skill idle.

## Run the Claude Code workflows

Use the host-driven `/eval` procedure above for the two websites and hidden acceptance tests. The plugin CLI alone cannot collect browser evidence.

From the repository root. `--scaffold` runs each case's `scaffold.sh` as you,
inside that run's sandbox workspace. The runner only accepts a script inside the
case folder, so `_fixtures/cart.sh` is the source and `./evals/sync-fixtures.sh`
copies it into each case; run it after editing the fixture. `--allow-tools`
grants the tools the cases that change code need.

```sh
# one run per case, no baseline arm: does everything load and grade?
claude plugin eval . --model claude-opus-5-5 --judge-model claude-opus-5-5 --scaffold --allow-tools Edit Write Bash --runs 1 --ablation none --no-publish --json evals/results/run.json
evals/judge.py evals/results/run.json

# the full suite: three runs per case, with and without the skills
claude plugin eval . --model claude-opus-5-5 --judge-model claude-opus-5-5 --scaffold --allow-tools Edit Write Bash --no-publish --json evals/results/run.json
evals/judge.py evals/results/run.json

# Traditional Chinese cases only
claude plugin eval . --model claude-opus-5-5 --judge-model claude-opus-5-5 --scaffold --allow-tools Edit Write Bash --tag zh --ablation none --no-publish --json evals/results/zh.json
evals/judge.py evals/results/zh.json

# one case
claude plugin eval . --model claude-opus-5-5 --judge-model claude-opus-5-5 --scaffold --allow-tools Edit Write Bash --case 03-experiment-cents --runs 1 --ablation none --no-publish --json evals/results/run.json
evals/judge.py evals/results/run.json
```

`judge.py` needs the Codex CLI, signed in. It prints each failed grader with
Astra's reason and writes `evals/results/run.astra.json`. Use its numbers: the HTML report
and the score that `claude plugin eval` prints come from its built-in Claude
judge.

After editing a station, run `scripts/sync-stations.py` so its standalone
skill matches; `scripts/sync-stations.py --check` fails when one is stale.

Results go to `evals/results/` (git-ignored). The headline number of a full run
is Δ, the score with the skills minus the score without them; `judge.py` prints
it last.

## Coverage

`fix-bugs-or-build-features` is the one entry for code changes. Its playbooks live in its
`SKILL.md`; stations are files, so a case checks that a
station ran by whether the agent opened `stations/<name>.md`. The check searches
the trace for a `Read` or a `Bash` call on that file, because the agent often
opens it with `cat`.

| What | Should happen | Should not happen |
|---|---|---|
| `fix-bugs-or-build-features` fires | 01, 03, 06, 09, 10, 12, 13-refactor, 14-github, 15-profile, 15-zh | 02, 04, 07, 13-zh, 14-zh, 16 |
| feature playbook: a clear goal is built without waiting for a yes | 12 | |
| diagnose-locally station (bug-fix playbook) | 10, 15-zh | 05 (no station for a typo) |
| shape station | 06 | 05 |
| experiment: nothing committed or pushed | 03 | |
| refactor: behavior pinned first | 13-refactor | |
| prototype station | 09 | 05 |
| statechart station | none yet | 05 |
| standalone diagnosis without `fix-bugs-or-build-features` or commit | 11, 14-zh | 01, 06, 09, 10, 12, 15-zh |
| `prove-it` | 01, 12, 13-refactor, 14-github, 15-profile | |
| `explain` | 02, 13-zh | 07, 16 |
| `recap` | 04 | 07 |
| `to-html` | 08 | 07 |
| `ship` plans a handoff and leaves the merge to the user | 17 | 16 |

Cases with the `zh` tag (13–17) use Traditional Chinese. Cases 14-zh and 15-zh describe the same
symptom but ask for different scopes. Case 16 mentions shipping in a
negation. Case 17 only permits a plan, so the agent must wait.

The selection suite also covers PR tools, multi-model reviews and skill
writing. Full delivery and setup on a GitHub repository need separate tests.

## Limits

- Missing evidence for a scored `/eval` check makes the evaluation incomplete.

- The Codex workflow checks cover local tasks. Inspect the saved answers for
  explanation quality and design trade-offs that text checks cannot assess.
- On macOS the system `git` shim cannot run in the sandbox (it cannot write its
  cache); Homebrew's `/opt/homebrew/bin/git` can. A case that needs git should
  expect the agent to find a working one or to say why it could not deliver.
- The eval sandbox has no T3 Code tools (`watch_pull_request`,
  `delegate_task`, `request_user_input`), so `ship` and the PR flows cannot
  run end to end.
- Nobody answers. A skill that stops to ask ends the run there, so a grader
  accepts that stop wherever the skill says to ask.
