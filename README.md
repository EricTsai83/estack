# estack

The agent skills I use every day, built for
[T3 Code](https://github.com/pingdotgg/t3code) on Claude and Codex threads.
They use its tools directly: `delegate_task` for subagents and other
providers' models, `watch_pull_request` for waiting on PRs.

Install a skill and it works. No skill asks you to edit `AGENTS.md`,
`CLAUDE.md`, or any project file: each one reads the conventions your
repository already has and follows them over its own defaults. When you want
CI to hold every PR to the evidence the skills produce, run `/factory-init`
once in that repository.

## What it is for

An AI factory: the agent does the work, and I step in only where it needs me,
learning from what it did as I go.

- **The agent builds.** It takes a change from request to a proven PR,
  choosing its own methods.
- **I step in at three kinds of moment:** when the agent cannot solve
  something alone, when I want to give it an idea or a direction, and when a
  call is mine (whether a PR merges, anything that cannot be undone).
  The agent brings each one to me as a question with its recommendation first,
  and decides everything else with sensible defaults that it lists in its
  report.
- **I learn from what it did.** Each report says what changed and why it was
  decided that way. When I want to go deeper I ask: `explain`, `recap`,
  `to-html`.

Every skill here is judged by that: does it let the agent do more without me,
bring me in at the right moment, or help me understand the work?

## How they fit together

```
 a code change ─► factory  (the one entry; fires on its own)
                    │ routes to one playbook
                    ├ bug-fix     reproduce ─► root cause ─► fix ─┐
                    ├ feature     confirm ─► shape ─► build ──────┤
                    ├ refactor    pin behavior ─► reshape ────────┼─► prove ─► deliver
                    └ experiment  try it ─► report (never pushed) │   prove-it   file-pr
                                                                  │   (opens the PR,
                 stations the playbooks open:                     │    never merges)
                 diagnose · shape-first · prototype · statechart ─┘

 reviews, only when you say so:  review-loop · council · interrogate
 one station, by name, no route: diagnose · shape-first · prototype · statechart
 unattended to merged PR:        ship

 when you want to understand:    explain · recap      when you want to keep it:  to-html
```

`factory` is the only entry for a code change. It picks one playbook by the kind
of task (bug fix, feature, refactor, experiment, all written in its
`SKILL.md`), copies the steps into the agent's todo list, and a step opens the
station file that says how to do it. Stations are files inside `factory`, not
skills, so nothing can route around the playbook: the agent makes one routing
decision, and every change leaves through prove and deliver. This follows
pstack's design (one router, playbooks, nodes as files).

A proven change becomes a PR on its own: a PR is easy to close and is where you
review and redirect the work. Merging stays your call. Experiments end in a
report, not a PR; say "try", "see if", or "don't open a PR" to keep work local.

## Learning as you go

The factory builds the code; these skills keep you understanding it, when you
ask. The codebase and its history are the record, so nothing is written down on
its own: ask a question and get an explanation built from the code, the
commits, and the PR discussions; come back after a while and get a recap. What
is worth keeping is your call: ask, and `to-html` writes it up as a standalone
article in the project's docs, to learn from or share.

| Skill | For |
|---|---|
| `explain` | How something works (from the code) and why it is that way (from commits, PRs, and design docs), smallest answer first |
| `recap` | Where things stand after time away: what changed, what is done, what waits on you |
| `to-html` | A pattern, its preconditions, and when not to use it, as a standalone HTML article |

## Skills

**Model-invoked**: the agent reaches for these when the situation fits. You can
also type them.

| Skill | Fires when |
|---|---|
| [`factory`](skills/factory/SKILL.md) | A bug fix, feature, refactor, or code experiment is about to start |
| [`prove-it`](skills/prove-it/SKILL.md) | Before saying done, committing, or filing a PR |
| [`file-pr`](skills/file-pr/SKILL.md) | A change is proven, or you ask for a PR |
| [`babysit-pr`](skills/babysit-pr/SKILL.md) | You ask to watch or babysit a PR |
| [`leaving-pr-comments`](skills/leaving-pr-comments/SKILL.md) | The agent posts on GitHub for you |
| [`explain`](skills/explain/SKILL.md) | You ask how something works, why it is built that way, or what a change does |
| [`recap`](skills/recap/SKILL.md) | You come back to a thread or ask what changed or where things stand |
| [`to-html`](skills/to-html/SKILL.md) | You ask for an article, or to record a pattern from the work |
| [`write-skill`](skills/write-skill/SKILL.md) | A skill is being written or edited |

**Phrase-gated**: they run only when you say the phrase, but other skills can
call them.

| Skill | Say | What it does |
|---|---|---|
| [`review-loop`](skills/review-loop/SKILL.md) | "review loop" | One model from another provider reviews the change in rounds |
| [`council`](skills/council/SKILL.md) | "council" | Models from different providers each review and score the change |
| [`diagnose`](skills/diagnose/SKILL.md) | "diagnose", `/diagnose` | Finds a bug's root cause from a red loop, outside the factory route |
| [`shape-first`](skills/shape-first/SKILL.md) | "shape-first", `/shape-first` | Sketches two shapes as types and picks one, outside the factory route |
| [`prototype`](skills/prototype/SKILL.md) | "prototype", `/prototype` | Builds 2-3 throwaway designs to compare, outside the factory route |
| [`statechart`](skills/statechart/SKILL.md) | "statechart", `/statechart` | Model-checks a state flow and charts it, outside the factory route |

The last four are `factory`'s stations, also shipped on their own for when you
want one step without the whole route. Naming one keeps the work outside
`factory`: no playbook, and no commit or PR unless you ask. They fire only on
their name, so they never compete with `factory` when the agent routes a
change.

**User-invoked**: only you can start these.

| Skill | Say | What it does |
|---|---|---|
| [`ship`](skills/ship/SKILL.md) | `/ship` | Takes a change to a merged PR while you are away; merges low and medium risk, stops on high risk or a design picked on taste |
| [`interrogate`](skills/interrogate/SKILL.md) | `/interrogate` | Adversaries try to break the change; only findings proven by a run survive |
| [`factory-init`](skills/factory-init/SKILL.md) | `/factory-init` | Adds a PR template and a CI check that fails a PR missing its skills, checks, risk, or what was not verified |

Some skills call others. They still work alone, with a one-line fallback, but
install these together for the full route:

- `factory` uses `prove-it`, `file-pr`, `babysit-pr`. Its stations (`diagnose`, `shape-first`, `prototype`, `statechart`) are files inside it, so it needs none of the standalone station skills.
- `ship` uses `factory`, `prove-it`, `review-loop` (or `council`), `file-pr`, `babysit-pr`, `recap`.
- `explain` hands to `to-html` when you ask to keep an explanation.
- `file-pr` and `babysit-pr` use `leaving-pr-comments`.

## Usage

Use [`npx skills`](https://github.com/vercel-labs/skills) to pick the skills
each project needs. No need to clone this repo first:

```bash
cd ~/path/to/your-project

npx skills add EricTsai83/estack --list                # list available skills
npx skills add EricTsai83/estack --skill a,b --copy    # copy only a and b into this project
npx skills add EricTsai83/estack --all --copy          # copy every skill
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

## Requirements

- An authenticated [GitHub CLI](https://cli.github.com) (`gh`) for the PR skills.
- Node 22.18+ (or Bun / Deno) for the statechart station and skill; the first run installs
  [tla-ts](https://github.com/aidenybai/tla-ts) and needs the network.
- `bun` for `to-html`'s scripts.
- `review-loop`, `council`, and `interrogate` need T3 Code to reach other
  providers' models (`delegate_task`).

## Choose your models

`review-loop`, `council`, and `interrogate` name providers, not models. With no
settings they use each provider's latest flagship. To choose, put this in your
own `~/.claude/CLAUDE.md` (Claude) and `~/.codex/AGENTS.md` (Codex), so a new
model is one edit there and updating the skills does not overwrite it:

```markdown
## Models

When a skill needs a model from a provider, use:

- Claude: Opus 5.5
- GPT: Astra 6.3

Council: use both.
Single reviewer: use the one that did not write the change.
```

## Structure

```
skills/
  <skill-name>/
    SKILL.md              # required: frontmatter (name, description) + instructions
    agents/openai.yaml    # Codex display name, short description, invocation policy
    scripts/              # optional: scripts the skill runs
    LICENSE               # vendored skills: the upstream notice
  factory/
    stations/             # diagnose, shape-first, prototype, statechart: how each step is done
scripts/
  sync-stations.py        # builds skills/<station>/ from factory's stations; --check fails if stale
tools/
  factory-studio/         # local viewer: read the skill chain, annotate it, turn notes into a prompt
```

[`write-skill`](skills/write-skill/SKILL.md) holds the rules every skill here
follows.

## Evals

The agent decides when most of these skills run, so that judgment is tested.
[`evals/`](evals/README.md) runs real Claude Code sessions against a small
fixture repository and checks that each skill fires when it should, stays quiet
when it should not, and produces what the user needs. Run it before changing a
skill's description, a playbook, or a station; a misfire seen in real use
becomes a case there first.

## Sources

Some skills are vendored from MIT-licensed projects. Each keeps its upstream
`LICENSE` inside its folder, so the notice goes with it when `npx skills`
copies one skill.

| Skill | Upstream |
|---|---|
| `file-pr`, `babysit-pr`, `leaving-pr-comments`, `council`, `review-loop` (upstream `sol-loop`) | [tstack](https://github.com/t3dotgg/tstack) by Theo Browne, `1a1d7b0` (2026-12-05) |
| `interrogate`; the statechart and prototype stations and skills | [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, `4d5593e` |

Ideas from pstack, tstack, and Matt Pocock's
[skills](https://github.com/mattpocock/skills) (`diagnosing-bugs`,
`writing-for-agents`, the model-invoked / user-invoked split) shaped
`factory` (its router, playbooks, and the shape-first and diagnose stations), `prove-it`, `ship`, and `write-skill`,
which are written here. `explain` merges pstack's `teach`, `how`, and `why`;
`recap` merges pstack's `ketchup` and `recall` with tstack's `catch-up`
summary, read-only and model-invoked.

### Local changes

- T3 Code only: `babysit-pr` waits with `watch_pull_request` alone
  (`scripts/pr-wait` and its review-bot rules for Greptile are removed);
  `review-loop`, `council`, and `ship` drop their branches for other harnesses.
- `council`: runs with two providers when only two are reachable, and says so;
  stops and asks the user when three rounds in a row make no progress.
- `council`, `review-loop`, `leaving-pr-comments`: the description also says what
  the skill does, not only when it fires.
- `council`, `review-loop`, `interrogate`: name providers, not models, and take
  the models from your own instructions.
- `review-loop`: tstack's `sol-loop`, renamed because the reviewer is no longer
  always GPT Sol. It comes from a different provider than the model that wrote
  the change.
- `file-pr`: uses the `prove-it` report as its Verification section, and fills
  in the repository's PR template when there is one.
- `interrogate`: starts adversaries itself with `delegate_task` in worktrees,
  instead of borrowing pstack's `arena` phases.
- statechart station: runs TLC on tla-ts instead of Java; the Lean 4 proof mode
  is removed; opened by `factory`'s playbooks instead of a slash command.
- prototype station: pstack's `poteto-mode` prototype playbook, with the
  "experience first" principle folded in.
- `to-html`: script paths are relative to the skill's own folder.

To update a vendored skill, copy it again from a newer upstream commit,
reapply the changes above, and update the commit in the table.

## License

[MIT](LICENSE)
