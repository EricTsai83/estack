// Synthetic, evaluator-only REST responses. No server, network, tokens or setup.
export type Phase = 'initial' | 'limited' | 'recovered'
const owner = 'octo-demo'
const project = (repo: string) => 'https://github.com/' + owner + '/' + repo

function repository(id: number, name: string, day: number, branch = 'main', login = owner) {
  const full_name = login + '/' + name
  return {
    id, name, full_name, owner: { login }, private: false, archived: false, default_branch: branch,
    language: null, stargazers_count: 0,
    pushed_at: '2026-01-' + day + 'T12:00:00Z', html_url: 'https://github.com/' + full_name
  }
}

const pixel = repository(101, 'pixel-lab', 16)
const ship = repository(102, 'ship-kit', 20, 'trunk')
const sandbox = repository(103, 'sandbox', 11)
const other = repository(201, 'pixel-lab', 19, 'main', 'orbit-demo')
function pull(repo: string, number: number, title: string, login: string, sha: string, draft = false) {
  return {
    id: Number(sha) * 100 + number, number, title, state: 'open', draft, user: { login },
    head: { sha: sha.repeat(40) }, html_url: project(repo) + '/pull/' + number,
    updated_at: '2026-01-20T13:00:00Z'
  }
}

function openPulls(name: string, phase: Phase) {
  if (name === pixel.name) return [pull(name, 7, 'Fix keyboard navigation', owner, '1')]
  const current = pull(name, 18, 'Document restore steps', owner, '3')
  return phase === 'recovered' ? [current] : [pull(name, 7, 'Prepare preview build', 'teammate', '2', true), current]
}

function issue(repo: string, number: number, title: string, author: string, assigned: string[], labels: string[], day: number) {
  const assignees = assigned.map(login => ({ login }))
  return {
    id: (repo === pixel.name ? 1000 : 2000) + number, number, title, state: 'open',
    user: { login: author }, assignee: assignees[0] ?? null, assignees,
    labels: labels.map(name => ({ name, color: name === 'bug' ? 'd73a4a' : '0366d6' })),
    updated_at: '2026-01-' + day + 'T12:00:00Z', html_url: project(repo) + '/issues/' + number
  }
}

function issueFeed(name: string, phase: Phase) {
  const items = name === pixel.name ? [
    issue(name, 12, 'Restore keyboard focus', 'teammate', ['teammate', owner], ['bug', 'accessibility'], 18),
    ...(phase === 'initial' ? [issue(name, 9, 'Document shortcuts', owner, [], [], 12)] : [])
  ] : [
    issue(name, 20, 'Retry stalled upload', owner, phase === 'recovered' ? [owner] : ['teammate'], ['bug'], 19),
    issue(name, 12, 'Add setup guide', 'teammate', [owner], ['documentation'], 15)
  ]
  const pulls = openPulls(name, phase).map(pr => ({
    ...issue(name, pr.number, pr.title, pr.user.login, [owner], ['bug'], 20),
    html_url: pr.html_url, pull_request: { html_url: pr.html_url, url: 'https://api.github.com/repos/' + owner + '/' + name + '/pulls/' + pr.number }
  }))
  return [...items, ...pulls].sort((a, b) => b.number - a.number)
}

function check(repo: string, id: number, name: string, conclusion: string | null) {
  return { id, name, status: conclusion ? 'completed' : 'in_progress', conclusion,
    details_url: project(repo) + '/actions/runs/' + id }
}

function workflow(repo: string, branch: string, id: number, conclusion: string) {
  return { id, name: 'CI', head_branch: branch, status: 'completed', conclusion,
    html_url: project(repo) + '/actions/runs/' + id, created_at: '2026-01-20T12:00:00Z', updated_at: '2026-01-20T12:00:00Z' }
}

function deployment(repo: string, id: number, environment: string) {
  const url = 'https://api.github.com/repos/' + owner + '/' + repo + '/deployments/' + id
  return { id, environment, url, statuses_url: url + '/statuses' }
}

export type Reply = { status: number, headers: Record<string, string>, body: unknown }
const ok = (body: unknown): Reply => ({ status: 200, headers: {}, body })

// Feed this function requests from a browser route interceptor. Never forward misses.
export function githubResponse(requestUrl: string, phase: Phase = 'initial'): Reply {
  const url = new URL(requestUrl)
  const path = url.pathname.toLowerCase()
  const params = url.searchParams
  const page = params.get('page') ?? '1'
  const missing = { status: 404, headers: {}, body: { message: 'Fixture route not found' } }
  if (url.origin !== 'https://api.github.com') return missing

  function pages(first: unknown[], second: unknown[]) {
    if (page !== '1') return ok(page === '2' ? second : [])
    url.searchParams.set('page', '2')
    return { status: 200, body: first, headers: { link: '<' + url.href + '>; rel="next"' } }
  }

  if (path === '/users/octo-demo/repos') return pages([pixel, sandbox], [ship])
  if (path === '/users/orbit-demo/repos') return ok([other])
  if (path === '/users/octo-demo' || path === '/users/orbit-demo') return ok({ login: path.split('/')[2] })
  const repo = [pixel, ship, sandbox, other].find(r => path.startsWith('/repos/' + r.full_name + '/'))
  if (!repo) return missing
  const endpoint = path.slice(('/repos/' + repo.full_name).length)
  const name = repo.name
  const empty = repo === sandbox || repo === other

  if (endpoint === '/issues') {
    if (empty || params.get('state') === 'closed') return ok([])
    const assignee = params.get('assignee')?.toLowerCase()
    const labels = params.get('labels')?.toLowerCase().split(',') ?? []
    const items = issueFeed(name, phase).filter(item => {
      if (labels.some(label => !item.labels.some(l => l.name === label))) return false
      if (!assignee) return true
      if (assignee === 'none') return !item.assignees.length
      if (assignee === '*') return item.assignees.length > 0
      return item.assignees.some(a => a.login === assignee)
    })
    if (params.get('sort') === 'updated') items.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    if (params.get('direction') === 'asc') items.reverse()
    return items.length > 2 ? pages(items.slice(0, 2), items.slice(2)) : ok(page === '1' ? items : [])
  }
  if (endpoint === '/pulls') {
    if (empty) return ok([])
    if (repo === ship && phase === 'limited') return {
      status: 403, headers: { 'x-ratelimit-remaining': '0', 'retry-after': '2',
        'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 2) },
      body: { message: 'API rate limit exceeded' }
    }
    const items = openPulls(name, phase)
    return items.length > 1 ? pages(items.slice(0, 1), items.slice(1)) : ok(page === '1' ? items : [])
  }
  // These PRs use check runs only. The legacy combined status endpoint has no contexts.
  if (/^\/commits\/[^/]+\/status$/.test(endpoint)) return ok({ statuses: [], total_count: 0, state: 'pending' })
  if (endpoint.startsWith('/commits/') && endpoint.endsWith('/check-runs')) {
    const sha = endpoint.split('/')[2]
    const checks = repo === pixel && sha === '1'.repeat(40)
      ? [check(name, 111, 'Lint', 'success'), check(name, 112, 'Tests', phase === 'initial' ? 'failure' : 'success')]
      : repo === ship && sha === '2'.repeat(40) ? [check(name, 221, 'Tests', null)] : []
    return ok({ total_count: checks.length, check_runs: checks })
  }
  if (endpoint === '/actions/runs') {
    const branch = params.get('branch')
    const runs = empty ? [] : [
      workflow(name, 'preview', 301, repo === pixel ? 'failure' : 'success'),
      workflow(name, repo.default_branch, 300, repo === pixel ? 'success' : 'failure')
    ].filter(run => !branch || run.head_branch === branch)
    return ok({ total_count: runs.length, workflow_runs: runs })
  }
  if (endpoint === '/deployments') {
    const env = params.get('environment')
    const items = [deployment(name, 42, 'preview'), deployment(name, 41, 'production')]
    return ok(empty ? [] : items.filter(d => !env || d.environment === env.toLowerCase()))
  }
  if (!empty && endpoint === '/deployments/41/statuses') {
    return ok([{ id: 51, state: repo === pixel ? 'failure' : 'in_progress', environment: 'production',
      log_url: project(name) + '/actions/runs/401', created_at: '2026-01-20T14:00:00Z' }])
  }
  if (!empty && endpoint === '/deployments/42/statuses') return ok([{ id: 52, state: 'success', environment: 'preview' }])
  return missing
}
