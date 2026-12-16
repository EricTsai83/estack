---
name: factory
description: The one route for every code change, from request to delivered PR. Use first when the user asks to fix a bug, build or change a feature, refactor, or try an experiment in the code, before reading or writing that code.
---

# Factory

Every code change takes one route. Step 1 picks the playbook, the playbook lists the steps, and a step that names a station file says how to do it. Follow the playbook; skip a step only when the playbook gives it a condition that does not hold.

The project's own instructions outrank this skill and every file it opens: AGENTS.md, CLAUDE.md, CONTRIBUTING, a testing or PR policy, the PR template, CI. Read the ones that exist before the first edit. When one conflicts with a step here, follow the project and say so in one line.

Station files (`stations/...`) live in this skill's folder. Read each one when its step comes up, every time, even when you think you know what it says: it holds rules this file leaves out.

Some steps stop for the user's yes. A skill that started this run may grant some of those decisions in advance, as `ship` does for a user who is away. Follow its grant: take your recommendation, continue, and list each decision you made for the user in the report.

## 1. Route

Restate the user's goal and the smallest change that meets it, in one or two sentences. Then pick the one playbook that fits:

| The user wants | Playbook |
|---|---|
| Something broken, failing, flaky, or slow fixed | Bug fix |
| New or changed behavior, including a redesign | Feature |
| The same behavior in a better structure | Refactor |
| To find something out: "try", "see if", "would X work", "how fast is" | Experiment |

A change with an obvious cause and an obvious fix (a typo, a wrong constant, a one-line guard the user pointed at) skips the playbook: Build, Prove, Deliver below.

When you cannot tell whether the user wants a change or an answer, use Experiment: an unwanted PR costs the user a cleanup, a missing one costs a single reply.

Before the first step, copy the playbook's steps into your harness's todo or plan tool, and tick each one as it finishes.

## Playbooks

### Bug fix

Something is broken, failing, flaky, or slow. The fix ships only with evidence from a run.

1. **Reproduce.** Read `stations/diagnose.md` and get its red loop: one command that fails on this bug, already run. When no loop is possible, stop and ask as that file says.
2. **Find the root cause** with `stations/diagnose.md` step 2. Done when the evidence shows the mechanism.
3. **Check the shape**, when it applies:
   - The fix changes a data shape, an API, stored data or settings, or which module owns what: read `stations/shape-first.md` before the fix.
   - The bug lives in a flow with about four or more states, or events that can race: read `stations/statechart/statechart.md`.
4. **Fix** with the smallest change the evidence justifies (Build below). Revert what a refuted hypothesis motivated.
5. **Prove** (below), then close the loop as `stations/diagnose.md` step 4 says. The loop turning green is the first check `prove-it` runs, not a replacement for it: it shows this bug is gone, not what else the fix changed.
6. **Deliver** (below).

**Reply:** what was broken, the root cause, the fix, the loop's red output before and green output after (verbatim), the `prove-it` report, and how it was delivered.

### Feature

New or changed behavior.

1. **Confirm the goal.**
   - The request has two or more reasonable readings that lead to different results: ask once, each question with your recommended answer.
   - The change will take more than one pull request: send the restatement and wait for the user's yes before designing.
   - Otherwise send the restatement and continue without waiting. One pull request is cheap to redirect, and the choices that are not (an open design, stored data, a public API, a wire format) stop at their own station in step 2.
2. **Shape**, every row whose condition holds, in this order:

   | Condition | Station |
   |---|---|
   | Two or more reasonable designs change what users see, and the project has no precedent | `stations/prototype.md`; the user picks before the build |
   | The change touches a data shape, an API, protocol or IPC message, stored data or settings, or which module owns what | `stations/shape-first.md`: sketch two different shapes as types and pick one; stored data, a public API, or a wire format waits for the user's yes |
   | A flow has about four or more states, or events that can race | `stations/statechart/statechart.md` |

   When a station says to wait for the user's yes (stored data, a public API, a wire format, a design the user picks), stop there and ask; build only after the yes, unless the skill that started this run granted that decision in advance.
3. **Build** (below), split as "Work that takes several pull requests" says when it is that big.
4. **Prove** (below). A behavior users drive is proven by driving it on the real surface.
5. **Deliver** (below).

**Reply:** what changed for the user, the shape or design chosen and why, the `prove-it` report, how it was delivered, and any decision left for the user.

### Refactor

The same behavior in a better structure. No behavior changes; a change that turns out to need one goes back to routing as a feature.

1. **Pin the behavior** before moving anything: a characterization test, a snapshot, or an equivalence harness that captures what the code does now, and passes. A type check or lint is not a pin.
2. **Name the target shape.** When module boundaries, data shapes, or ownership move, read `stations/shape-first.md`. The new structure must delete branches, duplicates, or invalid states, not add indirection.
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

Every playbook builds the same way. Make the smallest change that meets the goal. Fix the case that happened, not every case that could. Remove dead code in the way before adding to it. Keep plans, research notes, and scratch files outside the repository unless the user asks to commit them. In a scope trade-off, choose the user's experience over implementation convenience: fewer features, each finished.

## 3. Prove

After the last edit, your next call is the Skill tool with `prove-it`, before you run the tests: it picks the checks, so running them first does the work twice and makes the change look finished. If it is not installed: run the smallest checks that show the changed behavior works, on the final revision, and report what ran, what was left out and why, and what remains unverified.

Before delivering, review your own diff once against the goal and cut what the goal does not need. Reviews by other models cost time and tokens, so they run only when the user names one: "review loop" (`review-loop`), "council" (`council`), "interrogate" (`interrogate`).

## 4. Deliver

A proven change to the repository becomes a PR without asking: a PR is easy to close, and it is where the user reviews the work and redirects it. Merging stays the user's call.

Open one when all of these hold:

- The playbook changes the repository (bug fix, feature, refactor, or the obvious-fix path). An experiment ends in a report instead.
- `prove-it` passed on the final revision. When the proof failed or could not run, report that instead of opening the PR.
- The user did not ask to keep it local ("don't open a PR", "no commit", "just locally"), and the project's instructions do not forbid it.
- The skill that started this run does not deliver the change itself. `ship` does: it stops this playbook after Prove and files the PR after its review.

Then:

1. Branch from the default branch when you are on it. Never commit to the default branch.
2. `file-pr`: a short PR that opens with the problem and carries the proof. Without a GitHub remote, commit to the branch and say so. When git or the network is unavailable, say so and give the commands that deliver it.
3. `babysit-pr` when the user asked to watch or merge it. Opening a PR does not start a babysit.
4. Merge only when the user asked. For an unattended run to a merged PR, the user says "ship" (`ship`).

## Work that takes several pull requests

- **Build behind a closed entry.** Pull requests that build a user-visible change merge while no menu, route, flag, or setting leads users to it.
- **Open the entry with its proof.** The pull request that lets users reach the change proves it on the real surface (the running app, the real API) before it merges.
- **One part at a time.** Several user-visible parts open one by one, each with its own proof, instead of one large check at the end.

Each part runs the playbook and ends at Deliver with its own PR. The next pull request branches from the default branch after the previous one merges. It branches from the unmerged one only when it needs that work, and its description says so.

## Report

Follow the playbook's **Reply**. Name the playbook you ran. For each step whose condition held, say what it decided and why; name a skipped step only when its condition held and you left it out, with why.
