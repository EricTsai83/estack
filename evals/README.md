# Evals

The skills work only when the agent picks the right one at the right moment,
and the skill then produces what the user needs. This suite checks both on real
Claude Code runs, with `claude plugin eval`.

## What a case is

One prompt, run against a small fixture repository built by
[`_fixtures/cart.sh`](_fixtures/cart.sh): a checkout app with one coupon bug, a
README typo, and a week of git history. Its graders check two things:

- **Outcome** (scored): what the user would notice. The bug is fixed and the
  fix is proven; the explanation cites the code; an experiment is not
  committed.
- **Routing**: `trigger-*` and `read-*` graders show which skill fired and which
  station file the agent opened. They are indicators (`arm: with-only`): the
  report shows them, the score leaves them out. `no-*` graders fail the case
  when a skill or action that must not happen happens, and they are scored.

The score is the outcome, not the path: a run that reaches the right result
without opening a station passes, and the indicators show how often that
happens.

## Rules

1. Every model-invoked skill has a case where it should fire and a case where
   it should not.
2. Every case has an outcome grader. A trigger check alone proves nothing.
3. Three runs per case, and a case passes only when all three pass. A skill
   that fires two times in three is not reliable.
4. A misfire seen in real use becomes a case first. Then change the skill, then
   run the whole suite.
5. Run the suite before merging a change to a skill's description or a
   station's condition.
6. The judge is a different model from the agent (`--judge-model sonnet`).

## Run

From the repository root. `--scaffold` runs each case's `scaffold.sh` as you,
inside that run's sandbox workspace. The runner only accepts a script inside the
case folder, so `_fixtures/cart.sh` is the source and `./evals/sync-fixtures.sh`
copies it into each case; run it after editing the fixture. `--allow-tools`
grants the tools the cases that change code need.

```sh
# one run per case, no baseline arm: does everything load and grade?
claude plugin eval . --scaffold --allow-tools Edit Write Bash --runs 1 --ablation none --judge-model sonnet --no-publish

# the full suite: three runs per case, with and without the skills
claude plugin eval . --scaffold --allow-tools Edit Write Bash --judge-model sonnet --no-publish

# one case
claude plugin eval . --scaffold --allow-tools Edit Write Bash --case 03-experiment-cents --runs 1 --ablation none --judge-model sonnet --no-publish
```

After editing a station, run `scripts/sync-stations.py` so its standalone
skill matches; `scripts/sync-stations.py --check` fails when one is stale.

Results go to `evals/results/` (git-ignored). The headline number of a full run
is Δ, the score with the skills minus the score without them.

## Coverage

`factory` is the one entry for code changes. Its playbooks and stations are
playbooks live in its `SKILL.md`; stations are files, so a case checks that a
station ran by whether the agent read it (`tool_used: Read` on
`stations/<name>.md`).

| What | Should happen | Should not happen |
|---|---|---|
| `factory` fires | 01, 03, 06, 10 | 02, 04, 07 |
| diagnose station (bug-fix playbook) | 10 | 05 (no station for a typo) |
| shape station | 06 | 05 |
| experiment: nothing committed or pushed | 03 | |
| refactor: behavior pinned first | none yet | |
| prototype station | none yet: in 09 the feature playbook first asks to confirm, and nobody answers | 05 |
| statechart station | none yet | 05 |
| station skill fires only by name (`diagnose`, `shape-first`, `prototype`, `statechart`) | 11 (`diagnose` named: runs alone, no `factory`, no commit) | 01, 06, 09, 10 |
| `prove-it` | 01 | |
| `explain` | 02 | 07 |
| `recap` | 04 | 07 |
| `to-html` | 08 | 07 |

Not covered yet:

- `file-pr`, `babysit-pr`, `leaving-pr-comments`: they need a GitHub remote.
- `sol-loop`, `council`: they fire on a phrase.
- `write-skill`: fires when a skill is written, which this fixture has no
  reason to do.
- `ship`, `factory-init`, `interrogate`: user-invoked, so the harness keeps the
  agent from calling them on its own.

## Limits

- Claude Code only. Codex threads are not covered.
- On macOS the system `git` shim cannot run in the sandbox (it cannot write its
  cache); Homebrew's `/opt/homebrew/bin/git` can. A case that needs git should
  expect the agent to find a working one or to say why it could not deliver.
- The eval sandbox has no T3 Code tools (`watch_pull_request`,
  `delegate_task`, `request_user_input`), so `ship` and the PR flows cannot
  run end to end.
- Nobody answers. A skill that stops to ask ends the run there, so a grader
  accepts that stop wherever the skill says to ask.
