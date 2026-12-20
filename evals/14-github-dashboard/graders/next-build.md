---
type: observation
---

Verify the saved project declares Next.js (`next`) and includes a package
manager lockfile. Confirm a clean production build runs `next build` and
the dashboard under test is a route in that build. Record the command,
exit status and route. An unused dependency or a separate static demo fails.
Fail a build that requires GitHub data at build time. Cite the source and
skip that request as described in [REPLAY.md](../REPLAY.md).
