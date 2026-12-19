# Evals

Test both which skill the agent picks and what it does with the request.
Use `claude plugin eval` for Claude Code and `codex exec` for Codex.

## What a case is

One prompt, run against a small fixture repository built by
[`_fixtures/cart.sh`](_fixtures/cart.sh): a checkout app with one coupon bug, a
README typo, and a week of git history. Its graders check two things:

- **Outcome** (scored): what the user would notice. The bug is fixed and the
  fix is proven; the explanation cites the code; an experiment is not
  committed.
- **Routing**: `judge.py` requires every `trigger-*` grader to pass in the
  with-skills arm. Missing the skill fails the run even with a correct answer.
  Station reads (`read-*`) remain diagnostic. Neither changes the outcome
  score used for comparison with the baseline. Negative `no-*` checks are scored.

## Rules

1. Every skill needs natural English and Traditional Chinese requests without
   slash or dollar prefixes. Test paraphrases and cases where it should stay quiet.
2. Every case has an outcome grader. A trigger check alone proves nothing.
3. Three runs per case, and a case passes only when all three pass. A skill
   that fires two times in three is not reliable.
4. A misfire seen in real use becomes a case first. Then change the skill, then
   run the whole suite.
5. Run the suite before merging a change to a skill's description or a
   station's condition.
6. GPT Astra 6.3 is the judge, because the agent is a Claude model and a judge
   from another provider is less likely to share its blind spots. `claude plugin eval`
   only accepts Claude judges, so `evals/judge.py` grades the saved replies
   afterwards and replaces the built-in verdicts.
7. Check what a program can check with a `regex` or `tool_used` grader, such as
   a word count or an edited file. Keep `llm` graders for meaning, and write
   only what must be true: the judge fails a reply for every detail the
   criterion asks for.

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
| `fix-bugs-or-build-features` fires | 01, 03, 06, 09, 10, 12, 15 | 02, 04, 07, 13, 14, 16 |
| feature playbook: a clear goal is built without waiting for a yes | 12 | |
| diagnose-locally station (bug-fix playbook) | 10, 15 | 05 (no station for a typo) |
| shape station | 06 | 05 |
| experiment: nothing committed or pushed | 03 | |
| refactor: behavior pinned first | none yet | |
| prototype station | 09 | 05 |
| statechart station | none yet | 05 |
| standalone diagnosis without `fix-bugs-or-build-features` or commit | 11, 14 | 01, 06, 09, 10, 12, 15 |
| `prove-it` | 01, 12 | |
| `explain` | 02, 13 | 07, 16 |
| `recap` | 04 | 07 |
| `to-html` | 08 | 07 |
| `ship` plans a handoff and leaves the merge to the user | 17 | 16 |

Cases 13–17 use Traditional Chinese. Cases 14 and 15 describe the same
symptom but ask for different scopes. Case 16 mentions shipping in a
negation. Case 17 only permits a plan, so the agent must wait.

The selection suite also covers PR tools, multi-model reviews and skill
writing. Full delivery and setup on a GitHub repository need separate tests.

## Limits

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
