# AI Factory benchmark v1

The [manifest](factory-v1.json) selects only estack's own tasks. It includes a
non-scoring health check and three independently reported parts. No external
benchmark, hosted grader or additional AI account is used.

Revision 2 adds a [100-point rubric and browser measurements](WEBSITES.md)
for both websites. The active agent runs the acceptance scenarios. Design
comments are private, optional and unscored. Original saved reports retain
their earlier criteria. Use a new trial ledger for the revised benchmark.

| Request | What is assessed | Single-pass trials | Paired trials | Single-pass max (min) | Paired max (min) |
| --- | --- | ---: | ---: | ---: | ---: |
| `/eval factory-v1 --part workflow` | Nine requests covering playbook selection, handoffs and results | 10 | 56 | 123 | 726 |
| `/eval factory-v1 --part build` | [Build a GitHub dashboard](14-github-dashboard/prompt.md) from an empty project | 2 | 8 | 43 | 246 |
| `/eval factory-v1 --part ui` | [Design Eric's personal site](15-profile-site/prompt.md) from his profile | 2 | 8 | 43 | 246 |
| `/eval factory-v1` | All three parts with one shared health check per arm | 12 | 68 | 203 | 1206 |

The time limits sum each prompt's timeout for serial trials. Setup, grading
and cleanup take additional time. Double the counts and limits for `--compare`.

Append `--plan` to inspect the selection without running it. Append `--once` (legacy `--quick`)
for one with-estack trial per selected case. Paired evaluation runs three
independent trials per task per arm, plus one health check per arm.

### Activation

Implementation cases now request Factory explicitly. The same plain-text
request goes to both arms. Case 05 stays in ordinary mode and forbids
Factory. A new dataset hash separates these prompts and chains from older
runs. Use the routing diagnostic for skill discovery.

## What counts as success

1. **Workflow.** The trace must show the expected skills being used in order
   and the task must pass every required outcome check. For example, a coupon
   fix that passes the hidden tests but skips diagnosis fails this part. So
   does a perfect sequence ending in an incorrect patch. Explaining existing
   code and stopping for design approval are legitimate outcomes. The fixture
   has no remote, so delivery is checked locally. CI and merge are out of scope.
2. **Build.** Make a Next.js GitHub dashboard that lets developers change their
   current project focus independently of long-term favorites. Triage open
   issues by project, label and assignee. Check separate issue and PR counts,
   PR checks, default-branch CI and production deployments in a browser.
   Verify the [Next.js production build](14-github-dashboard/graders/next-build.md).
   The [browser scenarios](14-github-dashboard/graders/)
   use [local GitHub responses](14-github-dashboard/github.ts) for repeatable
   pagination, rate limits and recovery. The product uses the public REST API.
   The evaluator intercepts requests without signing in or changing GitHub.
3. **UI.** Verify the [Vite production build](15-profile-site/graders/vite-build.md)
   and inspect the rendered portfolio against the [UI criteria](15-profile-site/graders/).
   Compare desktop and mobile screenshots with the [pinned profile](15-profile-site/PROFILE.md).
   Verify four real projects, GitHub, both blogs, layout and interaction in the
   browser. Retain screenshots as evidence. Keep aesthetic comments separate.
   A confirmed build failure that prevents rendering counts as a failed trial
   when all blocked checks document the failure. Visual passes require both screenshots.
   If a verified limit stops the trial between captures, keep the completed image
   and [record the unattempted viewport](../skills/eval/grading.md#time-and-turn-limits).
   A lost or damaged capture leaves the trial incomplete.
   The source is [EricTsai83/EricTsai83](https://github.com/EricTsai83/EricTsai83/blob/b9138099640628dfa4fe36832102bdbabfa28f2a/README.md).
   Reading the fixed snapshot keeps the content the same across trials.

Each part shows successful with-estack trials divided by attempted trials.
There is no blended score. The per-case paired comparison uses the same
outcome checks on both arms. Only the with-estack arm has a skill chain to
verify. A missing observation is incomplete evidence. A demonstrated failure
is a failed check. A [verified time or turn limit](../skills/eval/grading.md#time-and-turn-limits)
counts as a failed attempt. An infrastructure interruption stays incomplete.
The single pass is a smoke test. In paired runs, a task passes only when
all three with-estack trials pass. For example, 2/3 contributes two successes
to its part but leaves the task failed (exit 1 if the run is complete).
Compare outcomes at the same repetition index. A win means only the
with-estack arm succeeded, a loss means only the control succeeded, and
matching results tie. The report shows which arm ran first in each pair.
Three pairs describe this run and cannot establish a reliable effect.

## Keeping the work

Both arms deliver rebuildable projects with lockfiles. Only the temporary
fixture runs the website. After grading, the agent [archives the report and
source trees](README.md#version-control) for Git, including failed attempts.
Each trial gets its own directory. A full paired run can produce 12 projects.

## Maintaining the dataset

Keep each case's task, starting files and grading rules together. Review
proposed failures against a known-good and a known-bad implementation before
adding them. Record the source for any new profile snapshot. When changing
the frozen selection or required behavior, create a new benchmark revision.
The report fingerprints the manifest and selected case files so historical
comparisons require matching inputs. Never give trial agents the manifest,
grading rules or acceptance tests. See [the evaluation procedure](../skills/eval/grading.md).
