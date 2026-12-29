---
name: diagnose-locally
description: Use directly when asked to reproduce a bug or investigate its cause locally, even if a fix is also requested. A request to fix a bug and keep the patch local starts with factory.
---

# Diagnose Locally

When called by Factory, run steps 1–2 and return the failing command and cause before editing. Factory checks the design, applies step 3 and uses step 4 during verification. For a direct diagnosis, follow all four steps locally. Commit, push or open a PR only on request.

Redact secrets in every command, output, and artifact you show: write `<REDACTED>` in their place.

## 1. Get a red loop

Run one command that fails on this bug. You will rerun it after the fix.

Prefer a failing test at the closest seam. Other options include a curl or script against a running server; a CLI run diffed against known-good output; a headless browser script; replaying a captured request or event log; a throwaway harness around the one function; a fuzz loop for "sometimes wrong"; `git bisect run` between a good and a bad state.

Then tighten it: faster, a sharper assertion on the actual symptom, deterministic (pinned time, seeded randomness, isolated files).

For a flaky bug, aim for a higher reproduction rate, not a clean repro: loop the trigger, add load, narrow timing windows.

When no loop is possible, stop. List what you tried and ask the user for access to the environment that reproduces it, a captured artifact, or permission to add temporary instrumentation.

Done when you can show the command and its red output.

## 2. Find the cause

List the hypotheses. Each pass, take the test that rules out the most of them, run it, and drop what the evidence refutes. When program state is unclear, add logging and read it as the code runs.

The root cause is the first place the system went wrong, not the place it crashed. A guard is a fix only when the state it handles is legitimate.

When two fixes built on the same assumption have failed, write that assumption down and test it directly before writing a third.

Done when the evidence shows the mechanism, not just a correlated line.

## 3. Fix

Make the smallest change the evidence justifies. Revert anything a refuted hypothesis motivated, including logging.

## 4. Close the loop

Under Factory, rerun the failing command and confirm it passes as part of Factory’s Prove step. For a direct fix, invoke `prove-it` once for verification, starting with this command. If unavailable, run the project’s checks for the touched area and report what ran.

Keep a regression test when it captures a realistic regression at the lowest layer that shows it. A purely visual bug gets before-and-after screenshots instead of a new UI test. Extend an existing test before adding a new one.

**Reply:** What was broken, the root cause, the fix, and the loop's red output before and green output after, verbatim.
