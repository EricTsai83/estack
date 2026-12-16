---
name: diagnose
description: Find and fix the root cause of a bug from a reproducible signal, on its own, outside the factory route. Use only when the user asks for diagnose by name, such as "diagnose this" or /diagnose.
---

<!-- Generated from skills/factory/stations/diagnose.md by scripts/sync-stations.py. Edit the station, then run the script. -->

# Diagnose

The user asked for this skill by name, so it runs on its own, outside the `factory` route: do not call `factory`. The project's own instructions (AGENTS.md, CLAUDE.md, CONTRIBUTING, a testing or PR policy, CI) outrank this file. When the work changes code, prove it with the `prove-it` skill when it is installed, and commit, push, or open a PR only when the user asks.

Every shipped line traces to evidence observed while the code ran. A change that "might help" is a hypothesis, not a fix, and does not ship.

Redact secrets in every command, output, and artifact you show: write `<REDACTED>` in their place.

## 1. Get a red loop

**This is the skill.** A red loop is one command that fails on this bug and that you have already run. With it, the rest is mechanical. Without it, no amount of reading code will save you.

Build one, roughly in this order: a failing test at the closest seam; a curl or script against a running server; a CLI run diffed against known-good output; a headless browser script; replaying a captured request or event log; a throwaway harness around the one function; a fuzz loop for "sometimes wrong"; `git bisect run` between a good and a bad state.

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

Run the same loop: it is now green. Then call the Skill tool with `prove-it` for the rest of the change; if it is not installed, run the project's checks for the touched area and report what ran.

Keep a regression test when it captures a realistic regression at the lowest layer that shows it. A purely visual bug gets before-and-after screenshots instead of a new UI test. Extend an existing test before adding a new one.

**Reply:** What was broken, the root cause, the fix, and the loop's red output before and green output after, verbatim.
