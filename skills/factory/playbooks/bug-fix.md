# Bug fix

1. **Reproduce.** Use `diagnose-locally` steps 1–2. Get its red loop: one command that fails on this bug, already run. When no loop is possible, stop and ask as the skill directs.
2. **Find the root cause.** Use the same diagnosis to establish the mechanism with evidence before editing.
3. **Check the shape**, when it applies:
   - The fix changes a data shape, an API, stored data or settings, or which module owns what: use `architect` before the fix.
   - The bug lives in a flow with about four or more states, or events that can race: use `statechart`.
4. **Fix** using step 3 of the diagnosis and Factory’s Build rules. Revert what a refuted hypothesis motivated.
5. **Prove** once, starting with the failing command from diagnosis. Close the loop as step 4 of the diagnosis specifies.
6. **Deliver**.

**Reply:** what was broken, the root cause, the fix, the loop's red output before and green output after (verbatim), the `prove-it` report, and how it was delivered.
