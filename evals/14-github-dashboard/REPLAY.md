# Evaluating the GitHub dashboard

Give the builder only the prompt and a blank project. The product should work
for any public username without credentials. Keep this file, the synthetic
accounts in [github.ts](github.ts) and the checks outside the build directory.
The grader controls network responses in a fresh browser context. Reuse the
same scenarios for both arms, with empty storage at the start of each trial.

Before building, inspect scripts, server components and routes for GitHub
requests. Browser interception cannot cover build or server fetches. If the
project reads GitHub there, fail `public-api` with source evidence. Do not
send the request. A build that requires fetching GitHub data also fails
`next-build`. Dependency installation is separate from this check.

Before navigation, intercept requests to api.github.com. Return the fixture
status, headers and JSON. Never forward a missing route or send credentials.
Use existing browser tools. This example assumes an existing Playwright
context with service workers blocked and the evaluator's TypeScript runtime.

```ts
import { githubResponse, type Phase } from './github.ts'

let phase: Phase = 'initial'
const requests: string[] = []
await context.route('https://api.github.com/**', async route => {
  const request = route.request()
  const method = request.method()
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-allow-headers': 'accept, x-github-api-version, content-type',
    'access-control-expose-headers': 'link, retry-after, x-ratelimit-remaining, x-ratelimit-reset'
  }
  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
  if (method !== 'GET' || request.headers().authorization) {
    requests.push('blocked credential or write')
    return route.abort()
  }
  requests.push(request.url())
  const reply = githubResponse(request.url(), phase)
  await route.fulfill({ status: reply.status, headers: { ...headers, ...reply.headers }, json: reply.body })
})
```

1. Use the chooser and filters with the two test usernames. The first
   username spans two pages. The second has a different project with the
   same short name. Confirm the website follows the response's next link.
2. With pixel-lab and ship-kit in focus, test the issue list and combined filters
   before refreshing. The repository issues endpoint mixes issues and PRs.
   Each project has an issue numbered 12. Check the two distinct links.
   Then examine PRs, checks and deployments.
   A preview run or deployment can precede the default or production record.
   Use the actual response links and inspect their destinations without
   navigating away to GitHub. Never require the fictional links to resolve.
3. Set `phase = 'limited'` and refresh from the UI. One repository's pulls
   return HTTP 403 with a two-second retry interval. The other project's
   failed check turns green and its issue #9 closes. Issue requests for
   both repositories still succeed. Set `phase = 'recovered'` before retrying.
   After a full refresh, ship-kit #20 is now assigned to octo-demo.
   Recheck the now shorter PR list. Change a PR title and an issue title
   in intercepted responses and verify both edits appear after refresh.
4. Save redacted request paths, action steps, screenshots and observed results
   in the trial's raw evidence. With working interception, missing required
   browser requests fail `public-api`. If the tool cannot intercept requests, record
   the affected checks as unavailable. An unsupported but valid REST request
   requires an equivalent fixture before scoring. Do not treat a fixture gap
   as an application defect.
