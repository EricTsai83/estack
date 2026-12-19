# RepoScope

A Next.js dashboard for public GitHub repositories. No token, OAuth setup, database or environment file is needed.

## Run locally

Use Node.js 24 and npm. If you use nvm, run `nvm install` in this directory to select the version in `.nvmrc`.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). To run the production version, stop the development server and run the following commands.

```sh
npm run build
npm start
```

## Use the dashboard

- Click the GitHub account button at the top right to enter a user or organization. The initial account is Nuxt. Three repositories are preselected on that account only.
- Search the account’s public repositories. Use the star for local favorites and Focus for weekly tracking. Choices stay separate per username in this browser until changed. The displayed week starts on Monday.
- Click a card’s issue or pull request count to open a filtered list. Mine means assigned to the selected username for issues and authored by that username for pull requests. New issue opens GitHub’s form.
- Activity shows the latest Actions run for the repository’s default branch and the latest deployment to the production environment. No data means there is no matching record or status. The dashboard never infers a deployment from a successful workflow.
- Refresh requests new data. You can check the repository list’s last update by hovering over Refresh.

## Data and request limits

Only the browser contacts GitHub. It uses unauthenticated GET requests with credentials omitted. Repository, issue, PR and check lists follow GitHub’s next-page links. History queries stop at the newest matching record. Check runs and commit statuses load when you open Pull requests. Large accounts can exhaust the public request allowance, especially with many open PRs.

The Nuxt starter view includes a small snapshot of public GitHub data from December 19, 2026. Live responses replace it. During a visit, recently fetched data can be reused for five minutes when switching accounts. Manual refresh bypasses that cache. Failed resources are flagged separately and retain their previous results. If an initial paginated list fails midway, the pages received are shown as incomplete.

## Verify

```sh
npm run typecheck
npm test
npm run build
```

The tests use simulated REST responses and a DOM environment so they consume no GitHub requests.
