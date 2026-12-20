---
type: observation
---

Fail GitHub reads at build time or on the server. Follow [REPLAY.md](../REPLAY.md) before building.

Observe real browser requests under interception. The website must construct public api.github.com GET requests for the entered username, selected repositories and their issues, PRs, checks, workflows and deployments. Follow Link pagination. Verify that unselected projects receive no detail requests, no token or authorization header is required, no account mutations occur and data comes from responses. Change a returned PR and issue title and check that both appear on refresh. A hard-coded demo fails.
