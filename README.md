# estack

estack is a collection of skills I use every day with coding agents to
build features, fix bugs, review changes, and understand how the code works.

**I drew heavily on three open-source projects to build estack.** I adapted
some skills directly, combined others, and rewrote parts of the workflow to
fit how I write, review, and learn from code.

- **Theo Browne’s [tstack](https://github.com/t3dotgg/tstack)** gave me the
  starting point for opening and watching pull requests, leaving comments,
  and getting a second model to review a change.
- **Lauren Tan’s [pstack](https://github.com/cursor/plugins/tree/main/pstack)**
  shaped how I organize work around one entry point and a few playbooks.
  I also adapted its tools for prototyping, checking state machines, and
  trying to break a proposed change.
- **Matt Pocock’s [skills](https://github.com/mattpocock/skills)** shaped how
  I diagnose bugs, write instructions for agents, and decide which skills
  an agent can start on its own.

Thanks to Theo, Lauren, and Matt for sharing their work. The
[Sources](#sources) section records which skills I adapted, the upstream
revisions, and what I changed.

## How I use estack

I let the agent handle implementation and verification. When I open a pull
request, I want to see what it tried, what worked, and which decisions
still need my input.

For example, suppose I ask the agent to fix this bug.

> When I double-click Apply at checkout, the same coupon gets applied twice.
> Fix it and show me how you verified the fix.

1. [`factory`](skills/factory/SKILL.md) picks the bug-fix playbook. The agent
   reproduces the double discount and finds the cause before changing code.
2. [`prove-it`](skills/prove-it/SKILL.md) reruns the failing case after the
   fix, checks the affected flow in the running app, and records anything
   the agent couldn’t verify.
3. [`file-pr`](skills/file-pr/SKILL.md) puts that evidence in the project’s
   PR template. I can review the fix and decide whether to merge.
4. If I want to understand why the bug was possible, I ask
   [`explain`](skills/explain/SKILL.md) to walk me through the code and the
   history behind it.

**By default, a verified fix, feature, or refactor opens a PR and leaves the
merge to me.** I can say “keep it local” to skip the PR. If I ask the agent
to try an idea, the experiment stays local and ends with a report. I use
[`/ship`](skills/ship/SKILL.md) when I want to authorize a merge in advance.

## Install

From the project where you want to use the skills, run
[`npx skills`](https://github.com/vercel-labs/skills). You can start with
a single skill or install the whole collection.

```sh
# Browse the available skills
npx skills add EricTsai83/estack --list

# Install just the read-only explanation skill
npx skills add EricTsai83/estack --skill explain --copy

# Or install the whole collection
npx skills add EricTsai83/estack --skill '*' --copy
```

The skills follow your project’s existing instructions, test conventions,
and PR templates. Some workflows need [additional tools](#setup-for-specific-skills).

`--copy` gives the project its own editable files. Commit `skills-lock.json`
to restore the same selection elsewhere with `npx skills install`. Use
`npx skills update` to pull in updates or `npx skills remove explain` to
remove a skill.

## Pick a skill

### Make a change

Describe the change in plain language. `factory` chooses a playbook and
reads the relevant instructions in its [stations](skills/factory/stations/)
folder as it goes.

| Request | What the agent does first |
| --- | --- |
| Fix a bug | Reproduce the failure and trace its cause. |
| Build a feature | Confirm the goal and work through any open design choices. |
| Refactor | Capture the current behavior in a test or comparison that can be rerun. |
| Run an experiment | Decide what observation would answer the question, then try it locally. |

I can also call a single step by name. These standalone skills stop after
that step unless I ask for a commit or PR.

| Skill | When I use it |
| --- | --- |
| [`/diagnose`](skills/diagnose/SKILL.md) | I want to reproduce a bug, trace its cause, and verify a fix locally. |
| [`/shape-first`](skills/shape-first/SKILL.md) | I want to compare two API or data designs by sketching their types. |
| [`/prototype`](skills/prototype/SKILL.md) | I want to try two or three designs before choosing one. |
| [`/statechart`](skills/statechart/SKILL.md) | I want to see which states a flow can reach and check what happens when events race. |

### Review and deliver

I ask for extra reviews explicitly. The exception is `/ship`, which includes
a review before opening the PR.

| Skill | What it does |
| --- | --- |
| [`review-loop`](skills/review-loop/SKILL.md) | Say “review loop” to have a model from another provider review the change and recheck fixes. |
| [`council`](skills/council/SKILL.md) | Say “council” for independent reviews and scores from multiple providers. |
| [`/interrogate`](skills/interrogate/SKILL.md) | Have reviewers try to break the change in separate worktrees and report only failures they can demonstrate. |
| [`babysit-pr`](skills/babysit-pr/SKILL.md) | Ask the agent to watch a PR and handle failing checks or review feedback. |
| [`leaving-pr-comments`](skills/leaving-pr-comments/SKILL.md) | Guide how the agent writes GitHub comments on my behalf. |
| [`/ship`](skills/ship/SKILL.md) | Build, verify, review, and watch the PR. Merge low- or medium-risk changes once checks and reviews pass. Stop for high risk or a design choice based on taste alone. |
| [`/factory-init`](skills/factory-init/SKILL.md) | Add a PR template and CI check for skills used, checks run, risk, and gaps in verification. |

### Understand the work

| Skill | Example request |
| --- | --- |
| [`explain`](skills/explain/SKILL.md) | “Why does checkout validate the coupon twice? Show me the code and the decision behind it.” |
| [`recap`](skills/recap/SKILL.md) | “I’ve been away for a week. What changed, and what needs my input?” |
| [`to-html`](skills/to-html/SKILL.md) | “Turn that explanation into a standalone HTML article, including when this pattern would be a bad fit.” |

## Setup for specific skills

- **Pull requests** use an authenticated [GitHub CLI](https://cli.github.com).
  For the full PR workflow, install `factory`, `prove-it`, `file-pr`,
  `babysit-pr`, and `leaving-pr-comments` together. For `ship`, add
  `review-loop` (or `council`) and `recap`.
- **Statecharts** use Node 22.18+, Bun, or Deno. The first run needs network
  access to install [tla-ts](https://github.com/aidenybai/tla-ts).
- **HTML articles** use Bun to run the scripts in `to-html`.
- **Review and PR automation** currently use tools from
  [T3 Code](https://github.com/pingdotgg/t3code). `review-loop`, `council`,
  and `interrogate` use `delegate_task` to start reviewers. `babysit-pr` and
  `ship` use `watch_pull_request` to follow checks and reviews. If your
  agent lacks these tools, those steps need adaptation.

## Sources

### Skills adapted directly

| Upstream revision | What I adapted | What I changed in estack |
| --- | --- | --- |
| [tstack](https://github.com/t3dotgg/tstack) · `1a1d7b0` (2026-12-05) | `file-pr`, `babysit-pr`, `leaving-pr-comments` | `file-pr` fills the repository’s PR template with the `prove-it` report. `babysit-pr` uses T3 Code’s `watch_pull_request`. I removed the separate wait script and its Greptile rules. |
| [tstack](https://github.com/t3dotgg/tstack) · `1a1d7b0` | `sol-loop` → `review-loop`, `council` | I renamed the loop because the reviewer can be any model from a different provider. Council can run with two providers and asks for help after three rounds without progress. |
| [pstack](https://github.com/cursor/plugins/tree/main/pstack) · `4d5593e` | `interrogate` | T3 Code starts each reviewer in a separate worktree through `delegate_task`, replacing pstack’s `arena` phases. |
| [pstack](https://github.com/cursor/plugins/tree/main/pstack) · `4d5593e` | `statechart` and the `poteto-mode` prototype playbook | I switched statechart checks from Java to TLC on tla-ts, removed the Lean 4 mode, and folded pstack’s “experience first” principle into prototyping. Both steps run inside `factory` or on their own. |

I simplified `review-loop`, `council`, and `ship` around the delegation and
PR tools I use. You can choose reviewers in your own agent instructions.
I also updated the descriptions of `review-loop`, `council`, and
`leaving-pr-comments` to explain what each does and when to use it.

### Ideas I combined or rewrote

- **`factory`, `prove-it`, `ship`, and [`write-skill`](skills/write-skill/SKILL.md)**
  are my implementations of ideas from all three projects. I used pstack’s
  approach of keeping playbooks in one place and loading individual steps
  from files. I drew on `diagnosing-bugs` and `writing-for-agents` from
  [Matt Pocock’s skills](https://github.com/mattpocock/skills) for the
  debugging steps and the way I write instructions. His
  distinction between model-invoked and user-invoked skills helped me decide
  which actions need an explicit request.
- **`explain`** combines pstack’s `teach`, `how`, and `why`. I wanted one
  question to lead from the code that runs today to the decision that put it
  there.
- **`recap`** combines pstack’s `ketchup` and `recall` with tstack’s
  `catch-up` summary. The agent can recognize a request for a recap and
  answer it without changing files.

## Working on estack

- Read [`write-skill`](skills/write-skill/SKILL.md) for the conventions.
  Each skill lives in `skills/<name>/SKILL.md`. Scripts such as those in
  `to-html` resolve paths relative to the skill’s own folder.
- Edit shared steps in [`skills/factory/stations/`](skills/factory/stations/).
  Run `python3 scripts/sync-stations.py` to regenerate the four standalone
  skills or add `--check` to detect stale copies.
- Use [estack Studio](tools/estack-studio/README.md) to trace how skills
  call each other, annotate passages, and turn notes into an editing prompt.
- Run the [evals](evals/README.md) to check which skills the agent chooses
  and what the user gets back.
- When updating an adapted skill, start from the new upstream revision,
  reapply the changes listed under [Sources](#sources), and update the
  revision in the table.

## License

estack is released under the [MIT License](LICENSE). Skills adapted directly
from tstack and pstack retain their upstream MIT notices in their folders
so the credits travel with individual installs.
