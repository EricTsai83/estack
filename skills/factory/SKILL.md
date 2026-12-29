---
name: factory
description: Start here for bug fixes, features, redesigns, refactors and code experiments, even when the patch must stay local. Explicit local diagnosis goes directly to diagnose-locally.
---

# Factory

For a standalone diagnosis, type sketch, prototype or statechart, use the corresponding skill directly. For a full change, invoke each skill named by the playbook when its condition holds. Use the installed skill by name or read its `../<name>/SKILL.md` relative to Factory. Give it the scope of this step and resume the playbook with its result. Factory owns verification, delivery and the final reply.

Install architect, diagnose-locally, prototype and statechart alongside Factory. If a required skill is missing, name it and stop before the step that depends on it.

Before editing, check project instructions, tests, CI and PR conventions. They take precedence. Note any conflict in one line.

**Before editing stored data, a public API or a wire format**, use `architect` once for the design. Show two alternatives as code, recommend one and end the turn for approval. Even `ship` cannot approve these decisions.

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

In your first message to the user, restate the goal, name the playbook and explain why it fits. Outline the smallest change or experiment and how you'll check it. Flag any decision you expect them to make. Keep it to one or two sentences.

For an obvious fix, keep the opening to one sentence, skip planning and go straight to Build, Prove and Deliver. Otherwise open the selected playbook file relative to this skill, track its steps in the plan tool and follow it. Its Build, Prove, Deliver and Report steps refer to this file.

If you switch playbooks, name the new one and tell the user why, then open its file before continuing.

## 2. Build

Make the smallest complete change that meets the goal. Remove dead code it replaces. Keep scratch files and research outside the repository unless requested.

## 3. Prove

Start verification with the original failing case. If `prove-it` is missing, run the smallest checks that cover the change and report results and gaps.

Review your diff and cut anything outside the goal. Use extra reviewers only on request or as directed by `ship`. Choose `review-loop` for iterative review, `council` for independent scores or `interrogate` to find reproducible failures.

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
