---
name: ship
description: Take a change to a merged PR while you are away. Proves it, gets it reviewed, files and babysits the PR, and merges it when the risk is low or medium. Say "ship, don't merge" to stop when it is ready.
disable-model-invocation: true
---

# Ship

The user is not watching this thread. Updates and the final message go unread until long after you stop. You own the work from its current state to a merged PR.

When the user said "don't merge", "stop before merge", or similar, run every step except the merge and stop when the merge gate passes.

## The grant

Asking for "ship" grants, for this task only:

- Running the tests this change needs without asking first: the app, a dev server, a browser, screenshots, simulators. Rules about *how* to test still apply; only ask-first rules are lifted.
- Force-pushing this PR's own branch with `--force-with-lease` after a rebase.
- Merging this PR when the merge gate passes and the risk is low or medium.

It does not grant production changes, deleting data, closing other PRs, or force-pushing any other branch, and it does not bypass a harness or system approval prompt.

## Steps

Each step that names a skill means: call the Skill tool with that name.

1. **Finish the change** with `factory`: run its playbook up to Prove. On the default branch, branch first.
2. **Prove it** with `prove-it`. Every change in the diff needs proof.
3. **Get a review** with `sol-loop`. When Sol is not reachable, use `council` with the providers that are. When no other model is reachable, review the diff yourself against the goal and say so in the PR.
4. **File the PR** with `file-pr`, rebased onto the latest default branch. Add a `Risk` line (below) to the description.
5. **Babysit** with `babysit-pr`. Prove each fix before you push it.
6. **Merge** when the merge gate passes and the risk is low or medium. When the risk is high, stop with the PR ready and ask.
7. **Clean up** what this task created: its worktree, its local branch, and processes it started, each by the handle you recorded.
8. **Report** in the shape of `recap` (one-line version: what waits on the user first, then what happened, then each call with your pick): the PR link, the merge commit, the proof, the risk call, and each decision you made for the user.

Nobody will prompt you again, so from step 1 to step 7 end your turn only while a `watch_pull_request` watch is armed on this PR: T3 Code wakes you on each check or review change, as `babysit-pr` describes. Ending the turn any other way stops the work.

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

Ask only when you cannot continue alone: you cannot prove the change, the merge gate cannot pass and you cannot fix it, the risk is high, the next step is outside the grant, the goal is ambiguous in a way that changes the result, or another PR makes this one obsolete. Decide everything else with sensible defaults and list those decisions in the report.

When no question tool exists or it returns no answer, leave the PR open and unmerged, and start the final message with the question.
