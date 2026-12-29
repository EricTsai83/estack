# Refactor

The same behavior in a better structure. No behavior changes; a change that turns out to need one goes back to routing as a feature.

1. **Pin the behavior** before moving anything: a characterization test, a snapshot, or an equivalence harness that captures what the code does now, and passes. A type check or lint is not a pin.
2. **Name the target shape.** When module boundaries, data shapes, or ownership move, read `../stations/architect.md`. The new structure must delete branches, duplicates, or invalid states, not add indirection.
3. **Move in small steps**, each one keeping the pin green. Delete the old path in the same change; no compatibility layer for code you own.
4. **Prove**. The pin staying green on the final revision is one of the checks `prove-it` runs.
5. **Deliver**.

**Reply:** the structure that changed, the pin you held it against and its result, what was deleted, the `prove-it` report, and how it was delivered.
