---
name: council
disable-model-invocation: true
description: Get independent reviews and scores from multiple models on request.
---

# Council

Start only when the user requests independent reviews from multiple models or an authorized workflow calls for them.

Before an audit, address outstanding PR comments, fix known issues, and run
relevant checks. Give council the updated implementation; do not defer known
fixes until reviews return. If the user wants to discard the implementation
and explore new ideas, skip fixes to code being replaced.

Bring in three delegates to help with the user's request, usually for review
or feedback. Use one strong model from each of three different providers, at
high reasoning effort. If the user's instructions (the request, `CLAUDE.md`,
or `AGENTS.md`) name council members, use exactly those, even when they are
only two. Otherwise pick the latest flagship model from each provider, for
example one Claude, one GPT, and one Gemini model.

Use `orchestrator_capabilities` to resolve the models, then
`delegate_task` to start one delegate per model in parallel. If only two providers are reachable, run with
those two and say so. With fewer, or when a named member is unavailable,
report it instead of substituting.

Give each delegate the request and relevant context. For review or feedback,
keep their work read-only. Collect their responses and summarize the useful
findings, disagreements, and recommended next steps.

Do not wait idle. When a result arrives, check its findings against the code
at once and decide what to fix while the other delegates run. Do not edit
files while a delegate still reviews the same checkout. If the user's
instructions mark a delegate as non-blocking, do not wait for it; treat a
late result as feedback and do not record its score.

For a code review, ask each delegate for a score out of 10.
Tell code-review delegates not to deduct points for missing permanent tests on
narrow fixes, UI polish, or exotic edges when the author provides verification
proof, and to flag low-value or redundant new tests in the diff.
Count each full review pass as one round.
A fresh review after fixes starts a new round.

If the work ends in a pull request, put the results in the PR description.
Put this section before the model and harness line at the end, with the model
names that ran:

```markdown
## Council review

Rounds: 2

| Delegate | Round 1 | Round 2 |
| --- | --- | --- |
| <Claude model> | 7/10 | 9/10 |
| <GPT model> | 8/10 | 10/10 |
| <Gemini model> | 7/10 | 9/10 |
```

If a delegate gives no score, write `no score`. Do not invent one.
If the PR is open, edit the description. Do not post a comment for this.
If there is no PR, put the same results in the final reply only.

If you agree with their recommendations, make the changes and request a fresh
review after. Continue this process until all delegates are satisfied with the
outcome. There is no round limit while rounds still make progress.

Stop and ask the user when the review is stuck, because more rounds then cost
time without changing the result. It is stuck when either holds:

- **Scores stall.** Take the lowest score any delegate gave in each round.
  Three rounds in a row do not beat the best of these so far. Lowest scores of
  7, 8, 8, 8, 8 are stuck at round 5.
- **A dispute repeats.** A finding you answered with evidence comes back in
  three later rounds.

Fix the real bugs you already know about, then ask. Show the scores by round,
what is still open with both sides in 2-3 lines each, and your recommendation:
accept it as it is, change the approach, or keep going. When the user says to
keep going, count the three rounds again from there.

Do not let repeated reviews result in scope creep. It is your job to fight to
keep scope limited. Never add tests or extract helpers solely to satisfy
optional nits or chase a higher score once real bugs are fixed.
