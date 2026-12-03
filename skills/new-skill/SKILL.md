---
name: new-skill
description: Create or refine a skill in the estack repo. Use when the user asks to add, make, or write a new skill, or to turn a workflow they just did into a reusable skill.
---

# New Skill

Skills live in the estack repo under `skills/<name>/`. Find the repo from the
`~/.claude/skills/new-skill` symlink target, or ask where it is.

## Understand the workflow first

Get from the user, or from the current conversation if they just did the work:

- What triggers it: the phrases they would say.
- What "done" looks like.
- The judgment calls that a fresh agent would get wrong. These are the reason
  the skill exists, so spend most of the words here.

If the user just did the workflow with you in this thread, draft from what
actually happened instead of asking them to describe it again.

## Write it

Follow `AGENTS.md` in the repo. In short:

- `name`: kebab-case, short, equal to the folder name.
- `description`: what it does plus when to use it, in one or two sentences.
- Body: direct instructions to an agent. State the goal and the bar for done.
  Use BAD / GOOD examples for judgment calls. Skip steps any competent agent
  already does.
- Keep it under about 120 lines. Split it into skills that call each other if
  it grows past that.
- Add `agents/openai.yaml` with `display_name`, `short_description`, and
  `default_prompt` so it works well in Codex.
- Put user-specific settings in `CLAUDE.md` / `AGENTS.md`, not in the skill.

BAD description

> ❌ Helps with PRs.

GOOD description

> ✅ File a concise pull request. Use when the user asks to file, open, or create a PR.

## Finish

1. Add a row to the Skills table in `README.md`, and list any skills it calls.
2. Run `./install.sh <name>` from the repo root.
3. Show the user the final `SKILL.md`. Commit only if they ask.
