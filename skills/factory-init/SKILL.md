---
name: factory-init
description: Add a PR template and a CI check that fails any PR whose description leaves out the skills used, the checks run, the risk, or what was not verified.
disable-model-invocation: true
---

# Factory Init

Skills ask the agent to show its evidence; this check makes a missing piece fail CI, for every PR, whoever filed it. It adds three files and touches nothing else: AGENTS.md, CLAUDE.md, and the project's own scripts stay as they are.

| From this skill's `assets/` | To the repository |
|---|---|
| `pull_request_template.md` | `.github/pull_request_template.md` |
| `pr-evidence.yml` | `.github/workflows/pr-evidence.yml` |
| `pr-evidence.mjs` | `.github/scripts/pr-evidence.mjs` |

The script needs only the Node that GitHub's `ubuntu-latest` runner already has; it adds no dependency to the project.

## 1. Look first

- The repository is on GitHub (`git remote -v`). Otherwise stop: the check is a GitHub Actions workflow.
- Note every target path that already exists, and any other PR template (`.github/PULL_REQUEST_TEMPLATE/`, `docs/pull_request_template.md`, a root `pull_request_template.md`).
- Note a workflow that already checks PR descriptions.

Done when each target path is marked *new* or *exists*.

## 2. Place the files

- A *new* path: copy the asset.
- An existing PR template: keep it, and append the four sections (`## Skills`, `## Checks`, `## Risk`, `## Not verified`) with their comments, leaving out any it already has under the same heading. Show the user the merged template before writing it.
- An existing `pr-evidence.yml` or `pr-evidence.mjs`, or another description check: show the difference and ask before replacing it.

## 3. Prove it

Run, from the repository root:

```sh
PR_BODY="$(cat .github/pull_request_template.md)" node .github/scripts/pr-evidence.mjs   # fails, naming all four sections
PR_BODY="$(printf '## Skills\nnone\n## Checks\n- tests: passed\n## Risk\n- Risk: low — docs only\n## Not verified\nnone\n')" node .github/scripts/pr-evidence.mjs   # passes
git diff --check
```

Done when the first command exits 1 naming the four sections, and the second exits 0.

## 4. Hand over

Leave the changes uncommitted unless the user asked to commit or open a PR; then deliver them with `file-pr`, and fill the new template in that same PR.

Report the files added or merged, the output of step 3, and one decision that stays with the user: to make `PR evidence` block merging, add it as a required check in the repository's branch protection or ruleset settings.
