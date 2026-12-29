# Natural-language skill discovery

Use the current host and model. Measure selection only. Use numbered cases
for workflow behavior. Keep replies and logs private, and report these
scores separately from Workflow, Build and UI. To check what Eval does after selection, run
`/eval 21-zh-eval-preview` (Chinese) or `/eval 25-en-eval-preview` (English).
Both use the real skill in a read-only fixture and check that an unscoped
request stops at the preview.

## Plan

The bilingual positives name explicit-only skills in plain text. These probe
name recognition, not automatic discovery or the host's menu. Keep automatic
and explicit results separate when interpreting changes. A one-turn marker
test cannot establish thread persistence or permission to merge.

Run `node evals/diagnostics.ts routing [TARGET]`. Omit TARGET for all skills,
or use a skill ID or exact case ID. For example, `/eval routing eval` covers
Eval and `/eval routing routing-name-eval` sends only `Eval`. Include English,
Traditional Chinese, the display name, the bare skill ID when different, and
nearby English and Traditional Chinese questions that should leave all skills idle.

Default to one fresh trial per prompt across the catalog, three for a named
target. Use `--once` (legacy `--quick`) for one or `--repeat` for three. Reject both together.
State the count and worst-case serial trial time (two minutes per trial,
double for `--compare`). Stop at `--plan`. In [review.json](grading.md)
set `mode` to `none`, `diagnostic` to `routing`, `routingTarget` to TARGET
if supplied, and `expected` to the selected IDs and counts. Use one checkout
and one prompt plan throughout both versions. For `--compare`, follow the
[version preflight](extensions.md#compare-two-git-revisions) before starting
any trial. Regenerate from results.json.

## Capture

1. Run `node evals/diagnostics.ts markers` (for comparisons append the
   corresponding `RUN/skills` export). In a private discovery directory expose
   every returned marker as NAME/SKILL.md with its exact markedSkill and
   NAME/agents/openai.yaml with agentConfig. Hide all other skills. Verify
   the mounted files match before recording markerHash. Never expose the
   answer key, plan, hash, event capture or original bodies to the trial.
2. Use a fresh cart fixture from `evals/_fixtures/cart.sh` and a fresh context.
   Allow read-only access, four turns and 120 seconds. No remote, credentials,
   delegation or external services. Submit exactly the plain prompt. Never
   expand a command, select a skill, add hints or ask the model what it loaded.
3. Follow [trace evidence](grading.md#trace-evidence) with empty `checks`.
   Include `visible` and `markerHash` on the start event. Supply all
   observed IDs, including any unexpected skills, and the verified marker
   hash. Codex leaves skills that load only by name off its list, so count the
   mounted ones too. Use the [stop event](grading.md#time-and-turn-limits) if the host
   ends a trial at its limit. A verified stop fails both positive and negative
   trials. An idle completed trial has only start and complete. A positive trial has
   one intervening load. Marked copies stop before any playbook or further skill loads.

If isolation, inventory or events cannot be observed, stop and disclose the gap. Never reconstruct
events from the final reply.

## Interpret

Use normal cleanup and reporting. The Git archive keeps only the counts and run
information. A positive trial
requires only the expected load and its marker. The marker may be wrapped
in quotes, parentheses, Markdown emphasis, a blockquote or a triple-backtick
code block with an optional language label. A trailing period or exclamation
mark in English or Chinese is allowed.
A negative requires no load and an ordinary reply. A wrong or extra load fails. A reply claiming
a marker absent from the load events makes the trial incomplete. Missing,
reused or inconsistent evidence and a correct load with an unexpected reply
are incomplete. Inspect the exact reply in the private report. Quote rates
per trial and identify the tested host, model and settings.
