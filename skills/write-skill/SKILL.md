---
name: write-skill
description: Create, edit or review an agent skill and its SKILL.md.
---

# Write Skill

## Choose the trigger

Name the action so it stands apart from similar skills even when descriptions are hidden. Describe the user's intent in one sentence. Allow natural-language requests in Claude and Codex. Add examples only if tests show they help.

Require an explicit request for costly reviews, setup and unattended delivery. Check authorization before acting and carry limits such as 「不要合併」 through handoffs.

## Write the workflow

- Follow the project's instructions and existing conventions. Explain any conflict briefly. Installation should require no project edits.
- Give each step a condition and an observable result. Keep hard limits explicit. Explain surprising rules once.
- Call other skills by name and give a fallback if missing. Each skill installs independently.
- Use T3 Code's `delegate_task` and `watch_pull_request` where appropriate. Resolve the user's chosen model or the provider's latest flagship with `orchestrator_capabilities`. Report missing tools. Omit instructions T3 already supplies.
- Move occasional reference material into sibling files and link it where needed. Aim for under 150 lines.

## Package and test

Keep `skills/<name>/SKILL.md` and `agents/openai.yaml` together. Resolve scripts relative to the skill directory. Retain upstream licenses and record source revisions and changes in the README.

Test English and Traditional Chinese paraphrases, a nearby non-match and the actual outcome. Repeat each three times. Remove a redundant rule or example and rerun the same cases. Keep the shorter version if readers can still identify when to start, what to do and where to stop, and the checks still pass.
