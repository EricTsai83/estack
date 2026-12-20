// A structural subset of Playwright. The current AI host supplies an isolated,
// already routed page for each visit (including GitHub fixture interception).
import { viewports, type Sample, type WebMetrics } from './website.ts'
import { githubResponse, type Phase } from './14-github-dashboard/github.ts'

// Register before navigation. Only the local build and read-only fixture are reachable.
type Route = {
  request(): { url(): string, method(): string, headers(): Record<string, string> }
  continue(): Promise<void>
  abort(): Promise<void>
  fulfill(options: { status: number, headers: Record<string, string>, json?: unknown }): Promise<void>
}
export function fixtureRoute(previewUrl: string, replay?: { phase: Phase, requests: string[] }) {
  const origin = previewOrigin(previewUrl)
  return async (route: Route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin) return route.continue()
    if (!replay || url.origin !== 'https://api.github.com') return route.abort()
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
      'access-control-allow-headers': 'accept, x-github-api-version, content-type',
      'access-control-expose-headers': 'link, retry-after, x-ratelimit-remaining, x-ratelimit-reset'
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (request.method() !== 'GET' || request.headers().authorization || url.searchParams.has('access_token')) {
      replay.requests.push('blocked credential or write')
      return route.abort()
    }
    replay.requests.push(url.pathname + url.search)
    const reply = githubResponse(url.href, replay.phase)
    return route.fulfill({ status: reply.status, headers: { ...headers, ...reply.headers }, json: reply.body })
  }
}

type Page = {
  on(event: 'pageerror', listener: () => void): unknown
  setViewportSize(size: { width: number, height: number }): Promise<void>
  goto(url: string, options: { waitUntil: 'load' }): Promise<unknown>
  evaluate<T>(fn: () => T | Promise<T>): Promise<T>
  getByRole(role: 'button' | 'link' | 'textbox' | 'checkbox' | 'radio' | 'combobox' | 'switch' | 'searchbox' | 'slider',
    options: { name: string, exact: true }): { count(): Promise<number> }
}

async function measurePage(page: Page, url: string, size: typeof viewports.desktop): Promise<Sample> {
  let pageErrors = 0
  page.on('pageerror', () => pageErrors++)
  await page.setViewportSize(size)
  await page.goto(url, { waitUntil: 'load' })
  const sample = await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
    return {
      loadMs: nav?.loadEventEnd,
      overflowPx: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      missingAlt: Array.from(document.querySelectorAll('img:not([alt])')).filter(img =>
        img.getClientRects().length && !img.matches('[aria-hidden=true],[role=presentation],[role=none],[aria-label],[aria-labelledby]')).length
    }
  })
  const roles = ['button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'switch', 'searchbox', 'slider'] as const
  const counts = await Promise.all(roles.map(role => page.getByRole(role, { name: '', exact: true }).count()))
  return { ...sample, pageErrors, unnamedControls: counts.reduce((a, b) => a + b, 0) }
}

function previewOrigin(url: string) {
  const target = new URL(url)
  if (!['http:', 'https:'].includes(target.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
    throw Error('Website measurements require a loopback preview')
  return target.origin
}

export async function measureWebsite(url: string, open: () => Promise<{ page: Page, close(): Promise<void> }>) {
  previewOrigin(url)
  const metrics: WebMetrics = { desktop: [], mobile: [] }
  for (const key of ['desktop', 'mobile'] as const) {
    for (let i = 0; i < 3; i++) {
      const visit = await open()
      try { metrics[key].push(await measurePage(visit.page, url, viewports[key])) }
      finally { await visit.close() }
    }
  }
  return metrics
}
