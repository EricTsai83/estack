// Normalize older report formats at the input boundary. Never change the source files.
import type { Metadata, Result, Trial } from './scoring.ts'
import { profile } from './case-catalog.ts'

export const comparisonVersion = 2

// Older ledgers and reports used a boolean for both views and a string for one.
export function normalizeCapture<T extends Pick<Trial, 'unattemptedViewports' | 'error'>>(trial: T): T {
  if (!('captureBlocked' in trial)) return trial
  const copy = { ...trial }
  const old = copy.captureBlocked
  delete copy.captureBlocked
  if (trial.unattemptedViewports !== undefined ||
      (typeof old !== 'boolean' && old !== 'desktop' && old !== 'mobile'))
    copy.error ||= '截圖紀錄格式錯誤'
  else if (old !== false) copy.unattemptedViewports = old === true ? 'both' : old
  return copy
}

export function normalizeArchive(meta: Metadata, data: Result) {
  if (meta.source === undefined && 'skills' in meta && typeof meta.skills === 'string' && meta.skills) {
    meta.source = 'live'
    meta.checkoutHash = meta.skills
    delete meta.skills
  }
  meta.startedAt ??= data.startedAt
  if ('traceKeys' in meta) delete meta.traceKeys
}

export function normalizeReplay(data: Result) {
  for (const c of data.cases) if (c.name === profile) {
    if (c.arms.with) c.arms.with = c.arms.with.map(normalizeCapture)
    if (c.arms.without) c.arms.without = c.arms.without.map(normalizeCapture)
  }
  const comparison = data.context?.comparison
  const workflow = data.cases.filter(c => c.expectedChain)
  if (comparison && comparison.version !== comparisonVersion) {
    // Unversioned Workflow history may contain outcome-only scores. Part totals already included the chain.
    const names = new Set(workflow.map(c => c.name))
    comparison.rows = comparison.rows.filter(row => !names.has(row.name))
  }
  // Results with a saved plan always store outcomePassed separately.
  if (data.suite.expected) return
  for (const c of workflow) for (const trial of c.arms.with) {
    // Early trials stored the standalone outcome in passed.
    if (trial.outcomePassed === undefined && typeof trial.passed === 'boolean') trial.outcomePassed = trial.passed
  }
}

// Keep raw evidence IDs intact when loading cases recorded before the renumbering.
const renamedCases = new Map([
  ['21-eval-preview', '21-zh-eval-preview'],
  ['13-zh-explain', '22-zh-explain'],
  ['14-zh-diagnose', '23-zh-diagnose'],
  ['15-zh-fix', '24-zh-fix']
])
export const caseDirectory = (id: string) => renamedCases.get(id) ?? id

// Keep the original website roster only for pre-revision saved Factory results.
export const originalWebChecks: Record<string, string[]> = {
  '14-github-dashboard': ['next-build', 'project-focus', 'open-issues', 'issue-triage', 'open-prs',
    'pr-checks', 'ci-deployments', 'refresh-recovery', 'public-api'],
  '15-profile-site': ['vite-build', 'profile-fidelity', 'project-links', 'hierarchy', 'art-direction', 'responsive', 'interaction']
}
