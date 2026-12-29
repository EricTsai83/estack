# <img src="assets/logo.svg" width="36" height="40" align="top" alt=""> estack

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

> Enable Factory Mode. When I double-click Apply at checkout, the same coupon gets applied twice.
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

**By default, `factory` opens a PR for a verified fix, feature, or refactor
and leaves the merge to me.** I can say “keep it local” to skip the PR.
If I ask the agent to try an idea, the experiment stays local and ends
with a report. I can ask the agent to [ship](skills/ship/SKILL.md) a
change when I want to authorize a merge in advance.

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

If you install only part of the collection, install `factory` together with
`architect`, `diagnose-locally`, `prototype` and `statechart`. Each can also
run directly. For verification and delivery see [PR setup](#setup-for-specific-skills).

**You only need the skills.** These commands leave out `evals/`, `tools/` and
the `eval` skill, which I use to test and develop estack itself. If an older
install gave you `eval`, run `npx skills remove eval`.

The skills follow your project’s existing instructions, test conventions,
and PR templates. Some workflows need [additional tools](#setup-for-specific-skills).

`--copy` gives the project its own editable files. Commit `skills-lock.json`
to restore the same selection elsewhere with `npx skills install`. Use
`npx skills update` to pull in updates or `npx skills remove explain` to
remove a skill.

### Modes and permissions

Open [the interactive guide](https://skills.ericts.com/#/modes) to try mode
switches and see what carries over. Its examples are simulations.

| How to start | Skills |
| --- | --- |
| Describe the task or name the skill | architect, catch-up, diagnose-locally, estack-guide, explain, prototype, prove-it, statechart |
| Invoke explicitly, or use through an authorized workflow | factory, ship, council, interrogate, review-loop, eval (development), babysit-pr, file-pr, setup-pr, leaving-pr-comments, to-html |

Ordinary mode leaves the agent free to choose relevant skills. Use
`$factory` in Codex or select `/factory` from a supported skill menu.
If a host hides a named dependency, the authorized workflow reads its
sibling file. Merely discussing a skill grants no permission.

| What I say | Current task | Next change in this thread |
| --- | --- | --- |
| Enable Factory Mode | Confirm and wait | Factory opens a PR after proof |
| Keep this fix local | Verify and stop locally | Prior default |
| Ship this change | Review, watch checks, merge if authorized and safe | Prior default |
| Ship every change in this thread | Set the default | Ship, unless I override it |
| Don't merge this one | Stop before merge | Prior default |
| Stop automatic shipping | Clear the standing grant | PR in Factory, ordinary otherwise |
| Turn Factory off | Clear mode and grants | Ordinary |

Questions leave the mode intact. Experiments stop at findings. Standalone
Ship can use Factory for one build without enabling it for future work.
Ship never skips design approvals or high-risk checks. A merge grant does
not authorize production operations.

These are conversation instructions. Handoffs must carry the user's scope.
On compaction or a model switch, recover the latest choices from the same
thread. If unavailable, stop before privileged work and reconfirm. A new
or forked thread starts fresh. The site does not control the agent.

### Upgrading

Remove any former estack routing block that starts Factory on ordinary
changes. Preserve project-specific rules. No general `AGENTS.md` setup
is needed. If an automatic skill repeatedly misses despite a clear
description, add only its targeted hint, as in [our Architect example](AGENTS.md).
Refresh old copies and install Factory's four dependencies listed above.

| Old name | Current name |
| --- | --- |
| `fix-bugs-or-build-features` | `factory` |
| `factory-init`, `setup-pr-template-and-ci` | `setup-pr` |
| `recap` | `catch-up` (replace explicit invocations, ordinary requests for a recap still work) |
| `diagnose` | `diagnose-locally` |
| `adversarial-review` | `interrogate` |
| `shape-first`, `design-apis-and-types` | `architect` |

## Pick a skill

Ask in English, Chinese, or a mix. Use the skill picker for explicit entries when needed. Describe
what you want and where the agent should stop.

Not sure where to start? Ask “How do I use estack?” or 「estack 要怎麼用？」.
[`estack-guide`](skills/estack-guide/SKILL.md) reads the skills you installed,
recommends one and gives you a request to paste. It starts nothing itself.

| Example | First skill |
| --- | --- |
| 開啟 Factory，幫我修好結帳重複扣款的問題。 | `factory` |
| 幫我診斷重複扣款的原因，在本機修好就好。 | `diagnose-locally` |
| 我不太懂這段程式，怎麼會扣兩次款？ | `explain` |
| 我想找人審查這次改動，estack 裡該用哪一個？ | `estack-guide` |
| 先比較兩種 API 設計，暫時不要實作。 | `architect` |
| `$interrogate` 請審查者試著讓這次改動出錯，只列出能重現的問題。 | `interrogate` |
| `$setup-pr` 幫我設定 PR 模板，CI 要檢查有沒有填測試結果和風險。 | `setup-pr` |
| `$council` 請 Claude 和 GPT 各自審查，分別給我評分。 | `council` |
| `$babysit-pr` 幫我顧一下這支 PR，CI 掛了就處理，先別合併。 | `babysit-pr` |
| `$ship` 我下線了，幫我一路處理到審查跟 CI 都過，合併留給我。 | `ship` with a stop before merge |

### Make a change

With Factory enabled, describe the change in plain language. In its first message, the agent
names the playbook, explains why it fits, and says what it will do and how
it will check the result. For the coupon bug above, that might look like this.

> I’ll use **Bug fix** because a double-click applies the same discount twice.
> I’ll reproduce it, fix the cause, then double-click Apply again to check
> that the total reflects just one discount.

`factory` opens the matching [playbook](skills/factory/playbooks/) for the
whole task. If it switches, it tells you why. Each playbook calls the same
skills you can use directly, only when needed.

For example, “add saved carts” sends the [Feature playbook](skills/factory/playbooks/feature.md)
to [Architect](skills/architect/SKILL.md) to compare
two storage formats and wait for approval before building. “Just compare
two cart formats” uses that same file and ends with a recommendation.

The final report names an engineering principle only when it shaped a
decision. Here’s how that could read for the coupon fix.

> To make Apply **idempotent**, I changed the cart to store one discount
> per coupon code. Clicking twice now gives the same total as clicking once.

| Request | What the agent does first |
| --- | --- |
| Fix a bug | Reproduce the failure and trace its cause. |
| Build a feature | Confirm the goal and work through any open design choices. |
| Refactor | Capture the current behavior in a test or comparison that can be rerun. |
| Run an experiment | Decide what observation would answer the question, then try it locally. |

I can also ask for a single step in my own words. These standalone skills
stop after that step unless I ask for a commit or PR.

| Skill | When I use it |
| --- | --- |
| [`diagnose-locally`](skills/diagnose-locally/SKILL.md) | I want to reproduce a bug, trace its cause, and verify a fix locally. |
| [`architect`](skills/architect/SKILL.md) | I want to compare two API or data designs by sketching their types. |
| [`prototype`](skills/prototype/SKILL.md) | I want to try two or three designs before choosing one. |
| [`statechart`](skills/statechart/SKILL.md) | I want to see which states a flow can reach and check what happens when events race. |

### Review and deliver

I ask for extra reviews explicitly. Asking the agent to ship a change includes
a review before opening the PR. A request to open or watch a PR alone
leaves the merge to me.

| Skill | What it does |
| --- | --- |
| [`prove-it`](skills/prove-it/SKILL.md) | Run checks and report gaps. On its own, it stops at the report without committing, pushing, or opening a PR. |
| [`review-loop`](skills/review-loop/SKILL.md) | Have a model from another provider review the change and recheck fixes. |
| [`council`](skills/council/SKILL.md) | Get independent reviews and scores from multiple providers. |
| [`interrogate`](skills/interrogate/SKILL.md) | Have reviewers try to break the change in separate worktrees and report only failures they can demonstrate. |
| [`babysit-pr`](skills/babysit-pr/SKILL.md) | Ask the agent to watch a PR and handle failing checks or review feedback. |
| [`leaving-pr-comments`](skills/leaving-pr-comments/SKILL.md) | Guide how the agent writes GitHub comments on my behalf. |
| [`ship`](skills/ship/SKILL.md) | Build, verify, review, and watch the PR. Merge low- or medium-risk changes when authorized and checks and reviews pass. Stop for high risk or a design choice based on taste alone. |
| [`setup-pr`](skills/setup-pr/SKILL.md) | Add a PR template and CI check for skills used, checks run, risk, and gaps in verification. |

### Understand the work

| Skill | Example request |
| --- | --- |
| [`estack-guide`](skills/estack-guide/SKILL.md) | “I just installed estack. Which skill should I use to get this change reviewed?” |
| [`explain`](skills/explain/SKILL.md) | “Why does checkout validate the coupon twice? Show me the code and the decision behind it.” |
| [`catch-up`](skills/catch-up/SKILL.md) | “I’ve been away for a week. What changed, and what needs my input?” |
| [`to-html`](skills/to-html/SKILL.md) | “Use to-html on that explanation, and include when this pattern would be a bad fit.” It loads only when you name it. |

Use `catch-up` for all four requests. A question gives the agent permission
to look up current evidence. Only a request to continue starts work.

| Request | What the agent checks |
| --- | --- |
| “Quick recap?” (Progress) | Recent work, relevant PRs, checks and pending decisions. |
| “Do we still need that fix?” (Thread) | Earlier decisions, current default branch, other authors’ PRs and possible reverts. |
| “What have we tried across chats?” (Recall) | Conversations and project records grouped by topic, checked against current code. |
| “Finish what’s left locally.” (Resume) | The same evidence first, then only the remaining work within the original limits. |

If a second PR already solved the problem, the agent shows how it did so
and leaves the original branch and PR alone. When it cannot verify the
remote state, it tells you what remains unknown.

## Setup for specific skills

- **Pull requests** use an authenticated [GitHub CLI](https://cli.github.com).
  For the full PR workflow, install Factory and its four skills above, plus
  `prove-it`, `file-pr`, `babysit-pr`, and `leaving-pr-comments`. For `ship`, add
  `review-loop` (or `council`) and `catch-up`.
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
I use pstack’s [`architect`](https://github.com/cursor/plugins/tree/main/pstack/skills/architect)
name for the step that compares types, signatures and module boundaries.
I test English and Traditional Chinese requests separately.

### Ideas I combined or rewrote

- **`factory`, `prove-it`, and `ship`** are my implementations of ideas from
  all three projects. I used pstack’s approach of keeping playbooks in one
  place and calling individual skills as needed. The debugging steps draw on
  `diagnosing-bugs` from [Matt Pocock’s skills](https://github.com/mattpocock/skills).
- **How I write these skills** draws mainly on Matt’s
  [`writing-for-agents`](https://github.com/mattpocock/skills/blob/main/skills/productivity/writing-for-agents/SKILL.md).
  His distinction between model-invoked and user-invoked skills helped me
  decide which actions need an explicit request.
- **`explain`** combines pstack’s `teach`, `how`, and `why`. I wanted one
  question to lead from the code that runs today to the decision that put it
  there.
- **`catch-up`** draws on tstack’s `catch-up` and pstack’s `ketchup`,
  `recall` and session pickup. It compares the original goal with current
  work before recommending what to do next.

## Working on estack

You can skip this section if you only use the skills.

- Each skill lives in `skills/<name>/SKILL.md`, with its display name in
  `agents/openai.yaml`. To add one, start from the closest existing skill and
  describe it in one short sentence. Scripts such as those in `to-html`
  resolve paths relative to the skill’s own folder.
- For an explicit entry, pair `disable-model-invocation: true` in the skill
  header with `policy.allow_implicit_invocation: false` in `agents/openai.yaml`.
  Give the user an invocation and stopping point in Studio's `src/lib/modes.ts`.
  Keep automatic skills discoverable by their descriptions.
- Add test requests for each new skill to [`evals/requests.ts`](evals/requests.ts),
  then run `node --test evals/*.test.mjs`. The tests fail if a skill has none.
- Edit each skill directly in its own `SKILL.md`. Change the conditions for
  calling it in the relevant [playbook](skills/factory/playbooks/).
- Every pull request runs [CI](.github/workflows/ci.yml): the offline tests, the
  fixture sync check and the Studio build. Live evals stay manual because they use
  model quota.
- Use [estack Studio](tools/estack-studio/README.md) to trace how skills
  call each other, annotate passages, and turn notes into an editing prompt.
- Use `/eval factory-v1 --plan` to preview [estack's own benchmark](evals/FACTORY.md)
  for skill workflows, a Next.js GitHub dashboard and a Vite personal site.
  Completed runs prepare a [versionable report and project sources](evals/README.md#version-control).
- Use [`/eval`](skills/eval/SKILL.md) in the estack checkout to plan a
  test. It is marked `internal`, so `--skill '*'` skips it.
  `/eval factory --once` runs a single pass and `/eval factory` compares
  the same cases with and without estack. The current AI tool and model
  run the trials and assess the replies. The agent handles cleanup and
  uses an existing Node or Bun runtime to generate
  local HTML, Markdown and JSON reports. See [evals](evals/README.md).
- When updating an adapted skill, start from the new upstream revision,
  reapply the changes listed under [Sources](#sources), and update the
  revision in the table.

## License

estack is released under the [MIT License](LICENSE). Skills adapted directly
from tstack and pstack retain their upstream MIT notices in their folders
so the credits travel with individual installs.
