# Feature

1. **Confirm the goal.**
   - The request has two or more reasonable readings that lead to different results: ask once, each question with your recommended answer.
   - The change will take more than one pull request: ask the user to confirm the goal and wait for their yes before designing.
   - Otherwise continue without waiting. One pull request is cheap to redirect, and the choices that are not (an open design, stored data, a public API, a wire format) stop at their own station in step 2.
2. **Shape**, every row whose condition holds, in this order:

   | Condition | Station |
   |---|---|
   | Two or more reasonable designs change what users see, and the project has no precedent | `../stations/prototype.md`; the user picks before the build |
   | The change touches a data shape, an API, protocol or IPC message, stored data or settings, or which module owns what | `../stations/architect.md`: sketch two different shapes as types and pick one; stored data, a public API, or a wire format waits for the user's yes |
   | A flow has about four or more states, or events that can race | `../stations/statechart/statechart.md` |

   Wait for the user's choice unless the calling workflow explicitly grants a prototype decision. Report any choice you made for them.
3. **Build**, split as Factory’s "Work that takes several pull requests" says when it is that big.
4. **Prove**. A behavior users drive is proven by driving it on the real surface.
5. **Deliver**.

**Reply:** what changed for the user, the shape or design chosen and why, the `prove-it` report, how it was delivered, and any decision left for the user.
