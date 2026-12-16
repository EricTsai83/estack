---
name: write-skill
description: How to write an agent skill that fires at the right time and works in any repository right after install. Use when creating, editing, or reviewing a SKILL.md.
---

# Write Skill

A skill is a document an agent reaches through a pointer. The wording of the pointer decides when it fires; the body decides what the agent does every time it runs.

## 1. Choose who can start it

| Kind | Frontmatter | Description is | Use for |
|---|---|---|---|
| **Model-invoked** | (default) | A trigger for the model: "Use when <situation>, <situation>" | Discipline the agent should reach for on its own: diagnosing, proving, shaping |
| **Phrase-gated** | (default) | "Use when the user says '<phrase>'" | Costly work that only the user starts, but that another skill must be able to call (a multi-model review) |
| **User-invoked** | `disable-model-invocation: true` | One human-facing line, no trigger list | Grants of autonomy or side effects nobody should start by accident (`ship`) |

A user-invoked skill pays no context, but no other skill can call it. Pick model-invoked only when the agent, or another skill, must reach it on its own.

For a user-invoked skill, also set `policy.allow_implicit_invocation: false` in `agents/openai.yaml`, so Codex threads in T3 Code treat it the same way.

## 2. Write the description as the trigger

The description is always in context, so every word costs on every turn.

- Lead with what the skill does in one clause, then `Use when` and the situations.
- One trigger per distinct situation. Synonyms for the same situation are one trigger.
- Use the words the user and the codebase already use ("broken", "flaky", "PR"), so the shared language links them.

## 3. Make it work with no setup

A user installs the skill and it works. It never requires editing AGENTS.md, CLAUDE.md, or any project file.

- **Discover the project.** Read the conventions that exist (AGENTS.md, CLAUDE.md, CONTRIBUTING, CI workflows, package scripts, PR template) instead of assuming them.
- **Defer to the project.** The project's written rules outrank the skill. When one conflicts with a step, skip the step and say so in one line.
- **Call other skills by name.** Write "call the Skill tool with `prove-it`" and give a one-line fallback for when it is not installed. Never link into another skill's folder: each skill is installed on its own.
- **Target T3 Code.** Use its tools for its jobs: `delegate_task` for subagents and other providers' models, `watch_pull_request` for waiting on a PR. Leave out branches for other harnesses. When a needed tool is missing, say so and hand back instead of improvising. Name the provider a step needs, never a model: use the model the user's instructions name for it, or else its latest flagship, and resolve it with `orchestrator_capabilities` at run time.
- **Leave out what T3 Code already tells the agent.** Its system prompt covers linking PRs, not polling, and when to use `delegate_task`. A skill that repeats it pays tokens to say nothing.

## 4. Write the body

- **Steps end on a completion criterion** the agent can check: "Done when you can show the command and its red output", not "once you understand the bug".
- **State the target, not the ban.** "Write one-line comments" beats "don't write long comments". Keep a prohibition only for a hard guardrail, and pair it with the positive.
- **Give the reason for any rule that is not obvious.** A rule with its reason generalizes to cases the rule does not name. A user's decision carries its date.
- **Conditions, not rituals.** "When the change touches stored data: …" keeps the agent from running every step every time.
- **Leading words.** One word that already carries meaning (_red_ loop, _closed entry_, _owner_) replaces a sentence each time it appears.
- **Delete no-ops.** A sentence the model would obey anyway costs tokens and dilutes the rest.
- **Disclose what only some runs need.** Keep SKILL.md under about 150 lines; move reference that only some branches need into a sibling file, named where it is needed.

## 5. Package it

```
skills/<name>/
  SKILL.md             # name matches the folder
  agents/openai.yaml   # Codex display name, short description, policy
  scripts/             # optional; called by absolute path from the skill dir
  LICENSE              # when vendored: the upstream notice
```

A vendored skill records its upstream commit and every local change in the README's Sources section, so it can be updated from upstream later.

## 6. Try it

Start a fresh session in a real repository and give it a task that should trigger the skill, without naming it. Check that it fires, and that it stays quiet on a task that should not trigger it. A skill that only works when named is a user-invoked skill with a wasted description.
