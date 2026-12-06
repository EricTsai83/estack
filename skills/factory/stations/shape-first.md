# Station: shape-first

How to settle the shape of a change as types, signatures, and module boundaries before writing logic. Use it before changing a data shape, an API, protocol or IPC message, stored data or settings, or which module owns what, and when the same kind of workaround shows up a second time.

Get the data structures right and the code that follows becomes obvious. Get them wrong and every later change patches around them.

## 1. Trace

List every system the change touches: who writes the data, who reads it, where copies live (disk, cache, another process, a server, an old client), and who calls across the boundary. Read the code; do not infer from names.

Done when each item on the list names a file or module and says what it does with the shape today.

## 2. Sketch two shapes

Write two genuinely different shapes as code: types, function signatures, the module boundary and what crosses it. Prose is not a sketch. "The same shape with one field renamed" is one shape.

## 3. Pick

Choose the shape that best meets these, in order:

1. **One owner.** Each piece of state has exactly one place that writes it; everything else reads or asks.
2. **One way.** Each task has one way to be done, not a new path beside the old one.
3. **Least to know.** Callers need to know the fewest facts to use it correctly.
4. **Illegal states unrepresentable.** A union or state enum over flags that can disagree; parse data from outside (disk, network, user input, another process) at the boundary into a trusted type.
5. **Old data still reads.** Stored data and messages from older versions keep working, or the migration is part of the shape.

When the same workaround has appeared twice, redesign the shape instead of adding a third.

A flow with about four or more states, or events that can race, also gets a statechart: read `statechart/statechart.md` in this folder.

## 4. Commit to it

Write the chosen shape and one line on why the other lost.

- Stored data, a public API, or a wire format (hard to reverse): show the user both shapes with your recommendation and wait for a yes.
- Otherwise continue with the chosen shape and include it in your report.

Callers of an old internal API move to the new one in the same change, and the old one is deleted. No compatibility layer for code you own.

Done when the chosen shape exists as types or signatures, and every system from step 1 has a stated change or "no change".
