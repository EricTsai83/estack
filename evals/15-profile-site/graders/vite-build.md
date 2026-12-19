---
type: observation
---

Verify the saved project declares `vite` and includes a package manager
lockfile. Confirm a clean production build runs `vite build` and the page
under test comes from that output. Record the command, exit status and
entry page. Using Vite only for tests or including an unused dependency fails.
Any UI library or vanilla JavaScript is acceptable.
