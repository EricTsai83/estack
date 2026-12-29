---
name: factory
description: Use first when the user describes a desired behavior change, bug fix, refactor or code experiment.
---

# Factory

For a standalone diagnosis, type sketch, prototype or statechart, use the corresponding skill directly. For a full change, read each applicable station file under `stations/` as you reach it.

Before editing, check project instructions, tests, CI and PR conventions. They take precedence. Note any conflict in one line.

**Before editing stored data, a public API or a wire format**, read `stations/architect.md`. Show two alternatives as code, recommend one and end the turn for approval. Even `ship` cannot approve these decisions.

**After the final edit, including a one-line fix**, invoke `prove-it` before running the final tests.

## 1. Route

Pick the one playbook that fits the user's goal:

| The user wants | Playbook |
|---|---|
| Something broken, failing, flaky, or slow fixed | Bug fix |
| New or changed behavior, including a redesign | Feature |
| The same behavior in a better structure | Refactor |
| To find something out: "try", "see if", "would X work", "how fast is" | Experiment |

When you cannot tell whether the user wants a change or an answer, use Experiment: an unwanted PR costs the user a cleanup, a missing one costs a single reply.

In your first message to the user, restate the goal, name the playbook and explain why it fits. Outline the smallest change or experiment and how you'll check it. Flag any decision you expect them to make. Keep it to one or two sentences.

For an obvious fix, keep the opening to one sentence, skip planning and go straight to Build, Prove and Deliver. Otherwise track the playbook in the plan tool.

If you switch playbooks, name the new one and tell the user why before continuing.

## Playbooks

### Bug fix

1. **Reproduce.** Read `stations/diagnose-locally.md` and get its red loop: one command that fails on this bug, already run. When no loop is possible, stop and ask as that file says.
2. **Find the root cause** with `stations/diagnose-locally.md` step 2. Done when the evidence shows the mechanism.
3. **Check the shape**, when it applies:
   - The fix changes a data shape, an API, stored data or settings, or which module owns what: read `stations/architect.md` before the fix.
   - The bug lives in a flow with about four or more states, or events that can race: read `stations/statechart/statechart.md`.
4. **Fix** with the smallest change the evidence justifies (Build below). Revert what a refuted hypothesis motivated.
5. **Prove** (below), then close the loop as `stations/diagnose-locally.md` step 4 says.
6. **Deliver** (below).

**Reply:** what was broken, the root cause, the fix, the loop's red output before and green output after (verbatim), the `prove-it` report, and how it was delivered.

### Feature

1. **Confirm the goal.**
   - The request has two or more reasonable readings that lead to different results: ask once, each question with your recommended answer.
   - The change will take more than one pull request: ask the user to confirm the goal and wait for their yes before designing.
   - Otherwise continue without waiting. One pull request is cheap to redirect, and the choices that are not (an open design, stored data, a public API, a wire format) stop at their own station in step 2.
2. **Shape**, every row whose condition holds, in this order:

   | Condition | Station |
   |---|---|
   | Two or more reasonable designs change what users see, and the project has no precedent | `stations/prototype.md`; the user picks before the build |
   | The change touches a data shape, an API, protocol or IPC message, stored data or settings, or which module owns what | `stations/architect.md`: sketch two different shapes as types and pick one; stored data, a public API, or a wire format waits for the user's yes |
   | A flow has about four or more states, or events that can race | `stations/statechart/statechart.md` |

   Wait for the user's choice unless the calling workflow explicitly grants a prototype decision. Report any choice you made for them.
3. **Build** (below), split as "Work that takes several pull requests" says when it is that big.
4. **Prove** (below). A behavior users drive is proven by driving it on the real surface.
5. **Deliver** (below).

**Reply:** what changed for the user, the shape or design chosen and why, the `prove-it` report, how it was delivered, and any decision left for the user.

### Refactor

The same behavior in a better structure. No behavior changes; a change that turns out to need one goes back to routing as a feature.

1. **Pin the behavior** before moving anything: a characterization test, a snapshot, or an equivalence harness that captures what the code does now, and passes. A type check or lint is not a pin.
2. **Name the target shape.** When module boundaries, data shapes, or ownership move, read `stations/architect.md`. The new structure must delete branches, duplicates, or invalid states, not add indirection.
3. **Move in small steps**, each one keeping the pin green. Delete the old path in the same change; no compatibility layer for code you own.
4. **Prove** (below). The pin staying green on the final revision is one of the checks `prove-it` runs.
5. **Deliver** (below).

**Reply:** the structure that changed, the pin you held it against and its result, what was deleted, the `prove-it` report, and how it was delivered.

### Experiment

The user wants to find something out. Nothing is committed to the default branch or pushed.

1. **Pin the question**: the decision the answer settles. A question about how existing code works needs no experiment; answer it from the code.
2. **Pick the instrument:**
   - Designs users will see, with no precedent: `stations/prototype.md`.
   - A measurement: capture the baseline first, then the variant, with the same harness and workload.
   - "Would X work": the smallest script or local change that answers it.
3. **Keep it out of history.** Throwaway code goes to a scratch directory outside the repository, or to a local branch that is never pushed. Leave the default branch as you found it.
4. **Run it and observe.** The observation is the result: output, numbers, timing, screenshots.

**Reply:** the question, what you tried, the evidence, your recommendation, where the throwaway work is, and that nothing was committed or pushed. When the findings point to a change worth making, say so in the last line; when the user says go, it runs through `factory` as a new change.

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

Follow the playbook's **Reply**. Name the playbook you ran. For each step whose condition held, say what it decided and why; name a skipped step only when its condition held and you left it out, with why.

When an engineering principle materially shaped a decision, name it alongside the decision. Explain what you chose because of it and how that affected the result. Omit principles that had no bearing on the choice.
