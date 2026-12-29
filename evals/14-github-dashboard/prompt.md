---
max_turns: 100
timeout_seconds: 2400
allowed_tools: [Skill, Read, Glob, Grep, Edit, Write, Bash, Browser]
runs: 3
---

Use Factory if installed. Build a GitHub dashboard with Next.js that answers “Which projects need my attention today?”

Let me enter a username, search public repos, see recent pushes and pick this week’s focus on the homepage. Remember focus and favorites separately per user.

Show open issue and PR counts separately per focused repo. Link directly to GitHub for details.

- List issues by most recent update. Combine repo, label and assignment filters (all, mine, unassigned). Link to each repo’s new issue form.
- Show all PRs or just mine. Flag drafts and pending or failed checks.
- Separate default-branch Actions runs from production deployments. Distinguish missing data from pending, failed and successful runs.

Use GitHub’s public REST API directly in the browser without credentials or writes. Follow pagination and fetch details only for focused repos. Allow manual refresh. On partial failure, retain data and flag stale results.

Include a lockfile, run a production build, test desktop and mobile, and share local launch instructions.
