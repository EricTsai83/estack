# estack

The agent skills I use every day. They work in Claude Code, Codex, and other
agents that support skills.

Inspired by [t3dotgg/tstack](https://github.com/t3dotgg/tstack).

## Skills

| Skill | Say | What it does |
|---|---|---|

## Usage

Use [`npx skills`](https://github.com/vercel-labs/skills) to pick the skills
each project needs. No need to clone this repo first:

```bash
cd ~/path/to/your-project

npx skills add EricTsai83/estack --list                # list available skills
npx skills add EricTsai83/estack --skill a,b --copy    # copy only a and b into this project
npx skills update                                      # pull in updates from estack
npx skills remove a                                    # remove a skill
```

- Skills install into the project by default (`.claude/skills/`,
  `.agents/skills/`, and so on, depending on the agent). Use `-a` to choose
  agents, for example `-a claude-code,codex`.
- `--copy` gives each project its own independent copy, so you can commit and
  edit it with the project.
- A `skills-lock.json` records where each skill came from. Run
  `npx skills install` to restore them on another machine.

## Structure

```
skills/
  <skill-name>/
    SKILL.md              # required: frontmatter (name, description) + instructions
    agents/openai.yaml    # optional: Codex display name and default prompt
    scripts/              # optional: scripts the skill runs
```

## License

[MIT](LICENSE)
