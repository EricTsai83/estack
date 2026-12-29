---
name: ship
disable-model-invocation: true
description: Handle delivery through review and PR checks only when explicitly asked to ship or take over unattended.
---

# Ship

Start only on an explicit request to ship or handle delivery unattended, or an active thread grant as defined below. A mention, question or request to open or watch a PR grants no autonomy. Ask if unclear.

**Stop where the user says.** Merge only on an explicit ship or merge request. For “don't merge”, 「先別合併」 or a handoff through checks only, tell `babysit-pr` to leave the PR open. Report readiness after step 5 and keep the branch.

## Scope and handoff

A setting change alone only updates the default and waits for a task. Ship is a delivery choice. A direct Ship request can use Factory's build steps without enabling Factory Mode. Default to this task only. Only an explicit instruction like “Ship every change in this thread” sets a thread default. A question, a new task by itself or a previous merge never grants permission. Apply a standing grant only to requested changes, never to questions, experiments or standalone advice. Announce its scope and carry the exact grant and any limits in same-thread handoffs.

Before any external action, especially after a pause, check the latest user instructions in this thread for overrides or revocation. Respect “local only”, “PR only” and “don't merge” immediately. Task limits expire with the task. A thread-wide stop, Factory off, a fork or a new thread clears the grant. If scope cannot be recovered from user instructions, withhold the action. A thread grant never relaxes the merge gate.

Read authorized dependencies at `../<name>/SKILL.md` when the host hides them. When taking over from Factory, reuse valid proof for the same head and the existing PR. Return to the previous mode after delivery.

## The grant

For each covered task, within the user's limits, you may:

- Run the necessary tests, app, browser, screenshots and simulators without asking first. Follow project testing rules and harness approvals.
- Rebase and push this PR's branch with `--force-with-lease`.
- Confirm the goal and choose a prototype for the user. Report those choices and the evidence behind them. A choice based on taste alone still blocks merging.

Wait for approval on stored data, public APIs and wire formats. This grant excludes production changes, data deletion, closing other PRs and force-pushing other branches.

## Steps

1. **Build** with `factory` through Prove only for remaining implementation work. Return here before Factory delivery. Branch first if on the default branch.
2. **Check coverage** against the diff. Run `prove-it` for any gaps.
3. **Review** with `review-loop` or, if requested, `council`. If no other provider is reachable, use a fresh reviewer on your provider's latest flagship, or review it yourself if delegation is unavailable. Disclose the fallback in the PR.
4. **Open the PR** or update the existing one with `file-pr` against the latest base. Include the risk assessment and screenshots or measurements for each prototype you chose between.
5. **Watch** with `babysit-pr`. Prove each fix before pushing. While waiting, leave `watch_pull_request` armed so T3 Code resumes on changes.
6. **Merge** only when authorized, the gate below passes and risk is low or medium. For high risk or a taste-only decision, leave the PR open and ask.
7. **Clean up** only this task's worktree, local branch and processes using their recorded handles.
8. **Report** in the Progress format from `catch-up`. Lead with pending decisions, then give the PR link, merge status or commit, proof, risk and decisions made for the user.

## Risk

Write `Risk: <low|medium|high> — <why>` in the PR description's `## Risk` section (the PR template's, when the repository has one).

**High** is any of:

- A release, tag, publication, signing, or packaging path.
- Deleting, moving, or migrating user data where a user could lose something.
- Authentication, permissions, secrets, or what an API or process exposes.
- Removing or weakening a check, test, or CI gate.
- A user-visible change whose proof on the real surface did not run.

**Medium** is a behavior change users can notice that is proven and has none of the above. **Low** is everything else.

## Merge gate

All of these, on the PR's latest head:

- Proof covers every change in the diff.
- Every required check passed. A cancelled or skipped job is not a pass. A job GitHub never started is re-run until it runs.
- Review bots have finished, and each finding is fixed or answered with a written reason. No human review requests changes.
- The branch is neither BEHIND nor DIRTY, and no base commit that landed after the last green run touches this PR's files.
- The default branch is green: its latest push run passed, so this merge does not land on a broken base.

Merge with the method the repository uses (check its settings and recent merged PRs). Never use `--admin` or another bypass. Merge one PR at a time. After the merge, follow the default branch's run for the merge commit to the end. If it fails, read the log: an infrastructure failure (no runner, a timeout in code the merge did not touch) is re-run once; a real failure is fixed forward at once, or reverted when the fix is not quick, and told to the user.

## Asking the user

A question in a normal message goes unseen and the thread looks done. Call `unwatch_pull_request` first, then use the question tool (`AskUserQuestion` on a Claude thread, `request_user_input` on a Codex thread) with the PR link, what blocks you, and the options with your recommendation first.

Ask only when you cannot continue alone: you cannot prove the change, the merge gate cannot pass and you cannot fix it, the risk is high, only taste picked the prototype variant, a shape for stored data, a public API, or a wire format needs the user's yes, the next step is outside the grant, the goal is ambiguous in a way that changes the result, or another PR makes this one obsolete. Decide everything else with sensible defaults and list those decisions in the report.

When no question tool exists or it returns no answer, leave the PR open and unmerged, and start the final message with the question.
