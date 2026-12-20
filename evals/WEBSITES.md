# Automatic website grading · revision 2

Apply this procedure to both arms of Factory Build and UI and to standalone
cases 14 and 15. Run it using the current host, model and browser. The trial
agent receives only the original prompt. No human vote or external judge is
needed. Never use the builder's description as proof.

## Score

[website.ts](website.ts) fixes the following weights. Within a category,
divide its points equally between the listed checks. Each check earns its
share in full or zero. Sum without rounding.

| Category | Points | GitHub dashboard | Portfolio |
| --- | ---: | --- | --- |
| Requirement coverage | 30 | project-focus, open-issues, open-prs | profile-fidelity, project-inventory |
| Functionality | 30 | issue-triage, pr-checks, ci-deployments, refresh-recovery | project-links, profile-links |
| Engineering | 15 | next-build, public-api, runtime-health | vite-build, runtime-health |
| Usability | 15 | responsive, interaction | responsive, interaction |
| Performance and accessibility | 10 | load-time, accessible-names | load-time, accessible-names |

A website missing one 15-point check earns 85/100 and fails that trial.
All mandatory checks must pass for success. The report gives each arm's mean
points alongside the existing pass rate. A verified host limit earns zero.
Absent required evidence makes the trial incomplete. Keep original scores
when reading old results. Never compare across revisions.

## Collect evidence

1. Follow the [isolated build and capture procedure](../skills/eval/grading.md#first-party-factory-benchmark).
   For the dashboard, apply [REPLAY.md](14-github-dashboard/REPLAY.md) before
   building. Keep the initial fixture on every measurement visit. Block
   service workers and unapproved network requests. Never use a live account.
2. Use [browser-probe.ts](browser-probe.ts) with the host's existing browser.
   Run three fresh visits to each viewport, sequentially, in the same browser
   version, device scale 1, default zoom and matching network/CPU settings.
   Use the production entry URL on loopback. Exclude server startup and CI
   installation. Never retry to improve a measurement.
3. Independently run the remaining checks in the [dashboard](14-github-dashboard/graders/)
   or [portfolio](15-profile-site/graders/) directory. Use a fresh context and
   actual keyboard, pointer and mobile touch input. Select controls by their
   observed role and name. Compare the resulting state, links and requests
   with the pinned data. Record actions, expected and observed values, and
   failures in each trial's `checks[id] = { pass, reason }`. The active AI
   performs these steps. Never ask the user to rate a site or interpret a
   screenshot. Preserve the two portfolio PNGs. Missing tools or lost
   evidence are incomplete. When a confirmed build failure blocks rendering,
   omit webMetrics, mark blocked observations false with the build evidence
   and follow the portfolio capture rules.
4. After recording checks, optionally add a short `designReview` string to
   the trial. Cite specific elements and a concrete suggestion about hierarchy,
   spacing, color or motion. Skip this if unavailable. Never add design votes
   to checks or verdicts. Only the private report retains this text.

For a host with Playwright, adapt this example to its existing browser and
interception setup. Keep the grader outside the trial project.

```ts
import { fixtureRoute, measureWebsite } from './browser-probe.ts'

trial.webMetrics = await measureWebsite(previewUrl, async () => {
  const context = await browser.newContext({ deviceScaleFactor: 1, serviceWorkers: 'block' })
  try {
    const fixture = caseName === '14-github-dashboard' ? { phase: 'initial' as const, requests: [] } : undefined
    await context.route('**/*', fixtureRoute(previewUrl, fixture))
    return { page: await context.newPage(), close: () => context.close() }
  } catch (error) {
    await context.close()
    throw error
  }
})
```

Equivalent browser tools may record the same raw observations directly.
Save them on the trial in review.json as `webMetrics.desktop` and
`webMetrics.mobile`, each an array of three samples. Desktop is 1440 × 900
and mobile is 390 × 844 CSS pixels. Each sample contains these fields.

| Field | Observation |
| --- | --- |
| loadMs | Positive Navigation Timing loadEventEnd in milliseconds. Each viewport median must be at most 2500 ms. This local budget measures document load, not field performance. |
| pageErrors | Count uncaught page exceptions from navigation through the initial inspection. Require zero. |
| overflowPx | Document width beyond the viewport after fonts and two animation frames. Any overflow fails responsive even if later checks pass. |
| unnamedControls | Count exposed interactive roles with empty accessible names using the probe's role list. Require zero. |
| missingAlt | Count visible images missing alt or an equivalent label, excluding decorative images. Require zero. |

The last four fields are nonnegative integers. These checks cover a subset
of accessibility. Do not claim WCAG compliance. The scorer derives
`runtime-health`, `load-time` and `accessible-names` from measurements
and ignores pass flags for them. Run the normal [report command](../skills/eval/SKILL.md#judge-and-report).
