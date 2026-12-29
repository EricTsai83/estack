---
name: factory
disable-model-invocation: true
description: Enable Factory Mode on explicit request for this thread. Route changes through playbooks until turned off. Ship can also call Factory for one task.
---

# Factory

## Thread scope

Start in ordinary mode. Only a direct request to use Factory (including a standalone invocation or 「開啟 Factory Mode」) turns it on for this conversation. A bug report, mention, quote, example or question about Factory cannot enable it. If the request only switches mode, acknowledge and wait. A request limited to one task expires with it. A call from Ship alone runs the playbook once and preserves the prior mode.

- While on, apply Factory to every subsequent change in this thread, even after a PR or a new task. Answer questions and standalone requests directly without starting delivery or dropping the mode. A mode switch alone never starts work.
- On “Factory off” or 「關閉 Factory」, stop applying Factory and clear pending delivery grants. A fresh thread or a fork starts ordinary with no grants. Never put thread choices in project instructions, files or global settings.
- Confirm switches and start each active reply with a short status in the user's language, e.g. “Factory ON · PR” or “Factory ON · Ship (this task)”. Include the mode, delivery scope, overrides and original user instruction in same-thread handoffs. After compaction, resume or model changes, recover the latest explicit choices and cancellations from this thread before acting. In T3 Code use thread history if needed. If unavailable, default to ordinary with no grants and ask before resuming privileged work. A status line alone cannot authorize an action.

## Delivery for a change

A verified fix, feature or refactor defaults to PR. Respect more restrictive instructions first. Apply task limits until that task ends, including across follow-ups. Clear them at completion or cancellation, then return to the thread default.

- **Local** (“keep this local”): stop after proof, before commit, push or PR unless the user expressly includes a local commit.
- **PR**: open or update a PR. Watching and merging need separate permission.
- **Ship**: use this only when the user requests it for this task or explicitly for all changes in this thread. Follow its grant from the start. For a later upgrade of existing work pass the current diff, proof and PR to Ship. Never restart a completed build or bounce between the two skills. A thread grant lasts until revoked, Factory exits or the thread ends. “Stop auto-shipping” returns to PR in Factory. “This one local” or “don't merge this one” overrides a standing grant for that task. Recheck scope before each external action, including after a wait.

## Working with other skills

For a standalone diagnosis, type sketch, prototype or statechart, use the corresponding skill directly. For a full change, invoke each skill named by the playbook when its condition holds. Use the installed skill by name or read its `../<name>/SKILL.md` relative to Factory. Give it the scope of this step and resume the playbook with its result. Factory owns verification, delivery and the final reply.

Install architect, diagnose-locally, prototype and statechart alongside Factory. If a required skill is missing, name it and stop before the step that depends on it.

Before editing, check project instructions, tests, CI and PR conventions. They take precedence. Note any conflict in one line.

**Before editing stored data, a public API or a wire format**, use `architect` once for the design. Show two alternatives as code, recommend one and end the turn for approval. Even Ship cannot approve these decisions.

**After the final edit, including a one-line fix**, invoke `prove-it` before running the final tests.

## 1. Route

Pick the one playbook that fits the user's goal:

| The user wants | Playbook |
|---|---|
| Something broken, failing, flaky, or slow fixed | Bug fix · `playbooks/bug-fix.md` |
| New or changed behavior, including a redesign | Feature · `playbooks/feature.md` |
| The same behavior in a better structure | Refactor · `playbooks/refactor.md` |
| To find something out: "try", "see if", "would X work", "how fast is" | Experiment · `playbooks/experiment.md` |

When you cannot tell whether the user wants a change or an answer, use Experiment: an unwanted PR costs the user a cleanup, a missing one costs a single reply.

In your first message for each change, restate the goal, name the playbook and explain why it fits. Outline the smallest change or experiment and how you'll check it. Flag any decision you expect them to make. Keep it to one or two sentences.

For an obvious fix, keep the opening to one sentence, skip planning and go straight to Build, Prove and Deliver. Otherwise open the selected playbook file relative to this skill, track its steps in the plan tool and follow it. Its Build, Prove, Deliver and Report steps refer to this file.

If you switch playbooks, name the new one and tell the user why, then open its file before continuing.

## 2. Build

Make the smallest complete change that meets the goal. Remove dead code it replaces. Keep scratch files and research outside the repository unless requested.

## 3. Prove

Start verification with the original failing case. If `prove-it` is missing, run the smallest checks that cover the change and report results and gaps.

Review your diff and cut anything outside the goal. Use extra reviewers only on request or as directed by Ship. Choose `review-loop` for iterative review, `council` for independent scores or `interrogate` to find reproducible failures.

## 4. Deliver

Open a PR for a verified fix, feature or refactor, including obvious fixes. Stop after the report for experiments, failed or missing proof, local-only requests or project rules against delivery. When `ship` called you, return the proof to it for review and delivery.

1. Branch from the default branch when you are on it. Never commit to the default branch.
2. `file-pr`: a short PR that opens with the problem and carries the proof. Without a GitHub remote, commit to the branch and say so. When git or the network is unavailable, say so and give the commands that deliver it.
3. `babysit-pr` when the user asked to watch or merge it. Opening a PR does not start a babysit.
4. Merge only when the user asked. For an explicit request to handle delivery unattended, follow the grant in `ship` from the start.

## Work that takes several pull requests

- **Build behind a closed entry.** Pull requests that build a user-visible change merge while no menu, route, flag, or setting leads users to it.
- **Open the entry with its proof.** The pull request that lets users reach the change proves it on the real surface (the running app, the real API) before it merges.
- **One part at a time.** Several user-visible parts open one by one, each with its own proof, instead of one large check at the end.

Each part runs the playbook and ends at Deliver with its own PR. The next pull request branches from the default branch after the previous one merges. It branches from the unmerged one only when it needs that work, and its description says so.

## Report

Follow the playbook's **Reply**. For an obvious fix, give the change, proof and delivery status. Name the playbook you ran. For each step whose condition held, say what it decided and why; name a skipped step only when its condition held and you left it out, with why.

When an engineering principle materially shaped a decision, name it alongside the decision. Explain what you chose because of it and how that affected the result. Omit principles that had no bearing on the choice.
