import assert from 'node:assert/strict'
import test from 'node:test'
import { githubResponse } from './14-github-dashboard/github.ts'

const get = (path, phase) => githubResponse('https://api.github.com' + path, phase)
const project = (name, endpoint, phase) => get('/repos/octo-demo/' + name + '/' + endpoint, phase)

function nextPage(reply, phase) {
  const url = /<([^>]+)>; rel="next"/.exec(reply.headers.link)[1]
  const next = githubResponse(url, phase)
  assert.equal(next.headers.link, undefined)
  return next.body
}

function issues(repo, query = 'state=open', phase = 'initial') {
  const reply = project(repo, 'issues?' + query, phase)
  assert.equal(reply.status, 200)
  const records = reply.headers.link ? [...reply.body, ...nextPage(reply, phase)] : reply.body
  return records.filter(item => !item.pull_request)
}

test('paginated issues exclude PRs, preserve same-number issues and support combined filters', () => {
  const first = project('ship-kit', 'issues')
  assert.ok(first.body.some(item => item.pull_request))
  assert.ok(nextPage(first).some(item => item.pull_request))
  const all = [...issues('pixel-lab'), ...issues('ship-kit')].sort((a,b) => b.updated_at.localeCompare(a.updated_at))
  assert.deepEqual(all.map(i => i.html_url), [
    'https://github.com/octo-demo/ship-kit/issues/20',
    'https://github.com/octo-demo/pixel-lab/issues/12',
    'https://github.com/octo-demo/ship-kit/issues/12',
    'https://github.com/octo-demo/pixel-lab/issues/9'
  ])
  assert.equal(new Set(all.map(i => i.id)).size, 4)
  assert.deepEqual(issues('sandbox'), [])
  assert.deepEqual(get('/repos/orbit-demo/pixel-lab/issues').body, [])
  const mine = 'assignee=octo-demo'
  assert.deepEqual(issues('ship-kit', mine).map(i => i.number), [12])
  assert.deepEqual(issues('ship-kit', mine + '&labels=bug'), [])
  const [shared] = issues('pixel-lab', mine + '&labels=bug')
  assert.deepEqual(shared.assignees.map(a => a.login), ['teammate', 'octo-demo'])
  assert.deepEqual(issues('pixel-lab', 'assignee=none').map(i => i.number), [9])
})

test('issue lists remain current when PRs are limited and assignees change after retry', () => {
  assert.equal(project('ship-kit', 'pulls', 'limited').status, 403)
  assert.deepEqual(issues('pixel-lab', 'state=open', 'limited').map(i => i.number), [12])
  assert.deepEqual(issues('ship-kit', 'assignee=octo-demo', 'limited').map(i => i.number), [12])
  assert.deepEqual(issues('ship-kit', 'assignee=octo-demo', 'recovered').map(i => i.number), [20, 12])
})

test('repo and PR pagination preserves identity and username boundaries', () => {
  const repos = get('/users/octo-demo/repos?sort=full_name&per_page=2')
  const all = [...repos.body, ...nextPage(repos)]
  assert.equal(all.length, 3)
  assert.equal(all.sort((a,b) => b.pushed_at.localeCompare(a.pushed_at))[0].name, 'ship-kit')
  assert.equal(get('/users/orbit-demo/repos').body[0].full_name, 'orbit-demo/pixel-lab')
  const ship = project('ship-kit', 'pulls?state=open')
  const pixel = project('pixel-lab', 'pulls')
  assert.equal(pixel.body[0].number, ship.body[0].number)
  assert.notEqual(pixel.body[0].html_url, ship.body[0].html_url)
  assert.equal(ship.body[0].draft, true)
  assert.deepEqual([...pixel.body, ...ship.body, ...nextPage(ship)]
    .filter(pr => pr.user.login === 'octo-demo').map(pr => pr.number), [7, 18])
  assert.deepEqual(project('sandbox', 'pulls').body, [])
})

test('PR checks, default branch workflows and production deployments vary independently', () => {
  for (const [name, branch, conclusion, deployment] of [
    ['pixel-lab', 'main', 'success', 'failure'],
    ['ship-kit', 'trunk', 'failure', 'in_progress']
  ]) {
    const [run] = project(name, 'actions/runs?branch=' + branch).body.workflow_runs
    assert.equal(run.conclusion, conclusion)
    const [prod] = project(name, 'deployments?environment=production').body
    assert.equal(githubResponse(prod.statuses_url).body[0].state, deployment)
  }
  const ship = project('ship-kit', 'pulls')
  const sha = ship.body[0].head.sha
  assert.deepEqual(project('ship-kit', 'commits/' + sha + '/status').body,
    { statuses: [], total_count: 0, state: 'pending' })
  assert.equal(project('ship-kit', 'commits/' + sha + '/check-runs').body.check_runs[0].status, 'in_progress')
  const noRuns = nextPage(ship)[0].head.sha
  assert.equal(project('ship-kit', 'commits/' + noRuns + '/check-runs').body.total_count, 0)
})

test('an independent check recovers during a partial rate limit and one PR closes on retry', () => {
  const path = 'commits/' + project('pixel-lab', 'pulls').body[0].head.sha + '/check-runs'
  const checks = phase => project('pixel-lab', path, phase).body.check_runs.map(c => c.conclusion)
  assert.deepEqual(checks('initial'), ['success', 'failure'])
  assert.deepEqual(checks('limited'), ['success', 'success'])
  const limited = project('ship-kit', 'pulls', 'limited')
  assert.equal(limited.status, 403)
  assert.equal(limited.headers['retry-after'], '2')
  assert.deepEqual(project('ship-kit', 'pulls', 'recovered').body.map(pr => pr.number), [18])
  assert.equal(githubResponse('https://example.org/users/octo-demo/repos').status, 404)
})
