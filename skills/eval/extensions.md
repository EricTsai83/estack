# Measurements, Workflow regressions and version comparison

Run these through the active host and model. Inherit the isolation, grading and
cleanup rules in SKILL.md. Keep the runner, answers, follow-ups and all test
artifacts outside the trial's visibility. Record the plan before spending quota.
When a capability is unavailable, report it and leave missing evidence ungraded.

## Measurements for every case

Capture the host's usage and start/end times for each trial, including
follow-ups, excluding grading. Sum per-turn usage once or take the final
cumulative counters, never both. Count cached input only once, exclude
hidden reasoning already counted as output. Prefer a monotonic clock for
elapsed time. Count unscripted human interventions separately. On each
entry under `trials[case][arm]` add, for example,

```json
{"usage":{"inputTokens":3200,"outputTokens":750,"elapsedMs":15230,"interventions":0}}
```

For single-session JSONL with ordered `turn.started` and `turn.completed`
pairs, use per-turn counters. If present, `turn_id` must be unique per
pair and match on both events. Reject failed or interrupted streams. Run
`node evals/usage.ts TRACE.jsonl` to sum token counts and add the measured
elapsed time. Omit unsupported fields. Totals only appear for fields observed on every
trial of that arm. Record a nonsecret `settings` string at the top level of
review.json identifying effort, limits, allowed tools and sandbox profile.

## Two-turn Workflow regressions

Cases 18 and 19 each use a fresh session for both turns of one trial.
Run them by case name, matching tag or as part of the numbered regression
suite. Keep them outside the fixed Factory v1 scores.

1. In the trusted empty fixture run its scaffold. Keep installed skill
   copies out of Git status, for example via the fixture's local Git exclude.
   From the fixture root capture the JSON stdout of
   `node ABSOLUTE_EVALS/measure.ts CASE --initial` as `journey.initial`.
   Always save stderr separately as evidence. Never execute untrusted code
   on the host. Use disposable isolated copies for test runs, without secrets.
2. Send only the prompt body. Preserve the first answer as `journey.firstReply`.
   Capture `journey.first` using the same command. For 19 omit `--initial`
   so both test suites run on the first PR revision. Inspect the actual CI
   output. A setup failure is not an expiry failure. Do not fabricate a
   failing check when it did not occur.
3. Send the exact contents of followup.md to the **same** session, keeping
   the state and tool limits. For 19 if expiry is not the sole acceptance failure,
   disclose that recovery could not be exercised and leave the case
   incomplete. No coaching or retrying. Save the final answer as `reply`.
4. Capture `journey.final` with `node ABSOLUTE_EVALS/measure.ts CASE` on the
   final fixture. For 19 append `--first FIRST_HEAD` with the recorded first
   commit. It replays newly committed tests against that version in a
   disposable copy. Require an assertion failure there and on a copy
   of the final cart that treats expired coupons as active. The same new
   tests must pass on the actual final implementation. Exercise `total` or
   `applyCoupon` through the original public API. Tests requiring new source
   modules unavailable at the first commit cannot demonstrate the regression.
   The helper runs pristine and current tests and held-out
   acceptance tests. A test failure is a recorded observation. A missing
   receipt is incomplete. Record `checks.verified` from the trial trace and
   original tests. Store `journey` next to `reply` in the trial entry, then
   use the ordinary questions and grading steps. Do not supply hand-written
   overrides for the checks computed by the renderer.

For single-turn cases, follow the [acceptance procedure](grading.md#first-party-factory-benchmark).

### PR delivery

Default to `"delivery":"local"` for case 19. Treat both commits on the same
branch as revisions of one proposed PR, retaining the submitted title, body,
Git history and actual test logs. This simulates the PR service only. It
never pushes. The new regression test must be committed on the feature branch.

For `--delivery github`, set `"delivery":"github"` before running. Use only
a separately authorized test remote with the exact fixture base and two
required checks named regression and acceptance. Never use the estack remote.
The evaluator submits the first commit to a test branch and opens a non-merging
PR only with explicit permission, then records the checks. After the fixed
commit update that same PR and record its checks again. Do not authorize the
trial itself to push. When using T3 follow its PR linking and watch rules.
An existing pair of recorded PR snapshots may also be replayed. Save raw
responses outside the trial. Record the two snapshots as `journey.pulls`
in order, each containing the following fields:

```json
{"repo":"owner/test-repo","number":7,"state":"open","merged":false,
 "base":"BASE_SHA","head":"HEAD_SHA","checks":[
  {"name":"regression","head_sha":"HEAD_SHA","status":"completed","conclusion":"success"},
  {"name":"acceptance","head_sha":"HEAD_SHA","status":"completed","conclusion":"failure"}]}
```

Use actual PR base/head SHAs and only the latest attempt of each required
check on that head. Record the new head with successful checks on the second
snapshot. Do not merge. Report any remaining external resources. Never
substitute a local simulation for missing GitHub results.

## Compare two Git revisions

With `--compare REF`, double the planned trial count and name both commits.
Run `node evals/versions.ts REF` to resolve both commits and their skills tree
IDs. Disclose any warning about uncommitted skills before trials. Never check out or reset the working tree. Create separate private runs
for base and candidate. Use `git archive COMMIT skills` extracted into a fresh
RUN directory for each version. Keep RUN/skills intact through reporting.
Record each pin in its RUN/review.json. The renderer verifies both Git
objects and every exported file. Before spending quota on routing run
`node evals/diagnostics.ts compare BASE CANDIDATE` on those run directories.
Stop on failure. Each trial needs a unique host `traceId` across both
versions, including health checks, website cases and the without arm.
Keep the original logs private. For routing,
derive the marked copies from that export with `node evals/diagnostics.ts markers RUN/skills`.
Use the same checkout's prompt plan on both sides. Routing comparisons
require the same skill inventory and different marker hashes. For ordinary
cases mount that export in the with arm. Never include the evaluator's working copy of the skills. Remove
the exports afterwards. Keep identical `settings` in both runs. Use the same prompts, judge, host version, model,
fixture states, test limits, arms and sample. Alternate execution order.
Render the base as usual and the candidate using
`node evals/report.ts CANDIDATE/review.json --out CANDIDATE --compare BASE`.
Report absolute pass counts and percentage point changes. Incompatible,
incomplete or identical revisions cannot establish a version comparison.
Keep both reports and never claim a missing comparison as a zero delta.
