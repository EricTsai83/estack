---
name: prove-it
description: Choose and run the checks that prove a change works, then report what was and was not verified. Use before saying a change is done, before committing or filing a PR, and when deciding which tests to run.
---

# Prove It

Proof is evidence you observed in this session against the real thing: command output, a run of the feature, a screenshot of the surface. "It compiles", a green mocked test for a UI flow, or another agent's report is not proof.

## 1. Find the project's checks

Look before choosing: CI workflow files, `package.json` scripts, a Makefile or justfile, CONTRIBUTING, any testing doc. A testing policy the project writes down replaces the table below wherever they differ.

## 2. Select from behavior

Read the diff and its callers. Classify by the behavior it can change, not by filename or size: a refactor can change runtime behavior, and a string can be an API key rather than display text. Combine every row that applies.

| The change | Smallest proof |
|---|---|
| Docs, comments, or instructions only | Links and anchors resolve, commands named in them exist |
| Display text only | Read the diff for meaning and placeholders; look at the surface if length or wrapping can change |
| Appearance confined to one surface | Look at that surface at the sizes and themes it affects |
| Logic confined to one module | Its existing tests, plus the type checker |
| Shared runtime, several modules, dependencies, build or config | What CI runs |
| Behavior a user drives (UI, CLI, API flow) | Run it and drive the flow on the real surface |
| Data loss or migration, permissions or security, concurrency, release or packaging | What CI runs, plus that boundary exercised for real |

To prove a fix, match the kind of bug: a logic, data, state, or protocol bug gets the smallest test that fails before the fix and passes after, at the lowest layer that shows it; a purely visual bug gets before-and-after screenshots. Extend an existing test before adding one. Leave out a test that only restates the implementation.

For each check you add beyond the smallest proof, name the failure it could catch. A check with no such failure stays out.

Before running anything, state the recipe in two or three lines: the behavior affected, the checks chosen, and why the expensive ones are left out. This is a statement, not a request for approval.

## 3. Run once on the final revision

Checks while editing answer a question; run them freely. After the last edit, run the selected checks once. A check that already passed on unchanged inputs counts; do not rerun it to label it final. Do not run a check on its own and again inside a composite command that includes it. After a later edit, rerun only what that edit affects.

Run `git diff --check` for every change.

## 4. Report

Use this shape:

- **Checks:** each command run on the final revision, and its result.
- **Left out:** each check that was not needed, and why.
- **Not verified:** what still lacks proof, and why. A missing tool or permission is *blocked*, not *not applicable*. A check the user waived is *untested*, not *passed*.

Stop when the selected checks pass, unless a new edit, a failure, or a concrete doubt calls for more.

## 5. Hand back

You report; you never deliver. Return the report to the skill that called you: `factory` continues at its Deliver step, `ship` at its next step.

When no skill called you (you ran on your own before saying done) and the user asked for a change to the repository, the change skipped the route. Call the Skill tool with `factory` and continue at its Deliver step, so every change leaves the same way. Skip this when the user chose to work outside `factory` (by naming a skill such as `diagnose`) or asked to keep it local.
