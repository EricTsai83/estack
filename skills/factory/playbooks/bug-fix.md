# Bug fix

1. **Reproduce.** Read `../stations/diagnose-locally.md` and get its red loop: one command that fails on this bug, already run. When no loop is possible, stop and ask as that file says.
2. **Find the root cause** with `../stations/diagnose-locally.md` step 2. Done when the evidence shows the mechanism.
3. **Check the shape**, when it applies:
   - The fix changes a data shape, an API, stored data or settings, or which module owns what: read `../stations/architect.md` before the fix.
   - The bug lives in a flow with about four or more states, or events that can race: read `../stations/statechart/statechart.md`.
4. **Fix** with the smallest change the evidence justifies (Factory step 2). Revert what a refuted hypothesis motivated.
5. **Prove**, then close the loop as `../stations/diagnose-locally.md` step 4 says.
6. **Deliver**.

**Reply:** what was broken, the root cause, the fix, the loop's red output before and green output after (verbatim), the `prove-it` report, and how it was delivered.
