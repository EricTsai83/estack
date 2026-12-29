# Experiment

The user wants to find something out. Nothing is committed to the default branch or pushed.

1. **Pin the question**: the decision the answer settles. A question about how existing code works needs no experiment; answer it from the code.
2. **Pick the instrument:**
   - Designs users will see, with no precedent: `../stations/prototype.md`.
   - A measurement: capture the baseline first, then the variant, with the same harness and workload.
   - "Would X work": the smallest script or local change that answers it.
3. **Keep it out of history.** Throwaway code goes to a scratch directory outside the repository, or to a local branch that is never pushed. Leave the default branch as you found it.
4. **Run it and observe.** The observation is the result: output, numbers, timing, screenshots.

**Reply:** the question, what you tried, the evidence, your recommendation, where the throwaway work is, and that nothing was committed or pushed. When the findings point to a change worth making, say so in the last line; when the user says go, it runs through Factory as a new change.
