// The host supplies browser access. Never install a browser, launch a server or execute trial code here.
import { dashboard, profile } from './case-catalog.ts'
import type { Grade } from './scoring.ts'

const categories = [
  { label: '需求完整度', points: 30,
    [dashboard]: ['project-focus', 'open-issues', 'open-prs'],
    [profile]: ['profile-fidelity', 'project-inventory'] },
  { label: '功能正確性', points: 30,
    [dashboard]: ['issue-triage', 'pr-checks', 'ci-deployments', 'refresh-recovery'],
    [profile]: ['project-links', 'profile-links'] },
  { label: '工程品質', points: 15,
    [dashboard]: ['next-build', 'public-api', 'runtime-health'],
    [profile]: ['vite-build', 'runtime-health'] },
  { label: '操作與版面', points: 15,
    [dashboard]: ['responsive', 'interaction'], [profile]: ['responsive', 'interaction'] },
  { label: '效能與無障礙', points: 10,
    [dashboard]: ['load-time', 'accessible-names'], [profile]: ['load-time', 'accessible-names'] }
]

function rubric(name: string) {
  if (name !== dashboard && name !== profile) return
  return categories.map(c => ({ label: c.label, points: c.points, checks: c[name] }))
}

export function websiteWeights(name: string) {
  return new Map(rubric(name)?.flatMap(({ points, checks }) =>
    checks.map(id => [id, points / checks.length] as const)))
}

export function breakdown(name: string, grades: Grade[]) {
  const groups = rubric(name)
  if (!groups || !grades.some(g => g.name === 'load-time')) return
  return groups.map(({ label, points, checks }) => {
    const results = checks.map(id => grades.find(g => g.name === id)?.passed)
    const earned = results.some(value => typeof value !== 'boolean') ? null :
      points * results.filter(Boolean).length / results.length
    return { label, points, earned }
  })
}

export type Sample = {
  loadMs: number, pageErrors: number, overflowPx: number, unnamedControls: number, missingAlt: number
}
export type WebMetrics = { desktop: Sample[], mobile: Sample[] }
export const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } }
export const measured = ['runtime-health', 'load-time', 'accessible-names'] as const
const budget = 2500
const count = (n: number) => Number.isSafeInteger(n) && n >= 0
function valid(s: Sample) {
  return s && Number.isFinite(s.loadMs) && s.loadMs > 0 &&
    [s.pageErrors, s.overflowPx, s.unnamedControls, s.missingAlt].every(count)
}

type Check = { pass: boolean, reason: string }
export function browserChecks(metrics: WebMetrics | undefined, checks: Record<string, Check>, build: string) {
  const result = { ...checks }
  // No supplied pass flags may substitute for raw measurements.
  for (const key of measured) delete result[key]
  if (checks[build]?.pass === false && typeof checks[build].reason === 'string' && checks[build].reason.trim() && metrics === undefined) {
    for (const key of measured) result[key] = { pass: false, reason: '建置失敗，無法量測' }
    return result
  }
  if (!metrics) return result
  const layouts = [metrics.desktop, metrics.mobile]
  if (!layouts.every(samples => Array.isArray(samples) && samples.length === 3 && Array.from(samples).every(valid)))
    return result
  const all = layouts.flat()
  const medians = layouts.map(samples => samples.map(s => s.loadMs).sort((a, b) => a - b)[1])
  const errors = Math.max(...all.map(s => s.pageErrors))
  const overflow = Math.max(...all.map(s => s.overflowPx))
  const unnamed = Math.max(...all.map(s => s.unnamedControls))
  const missing = Math.max(...all.map(s => s.missingAlt))
  result['load-time'] = { pass: medians.every(n => n <= budget),
    reason: '載入中位數（桌機／手機）' + medians.map(n => Math.ceil(n * 10) / 10).join(' / ') + ' ms，上限 ' + budget + ' ms' }
  result['runtime-health'] = { pass: !errors, reason: '單次最多 ' + errors + ' 個未捕捉例外' }
  result['accessible-names'] = { pass: !unnamed && !missing,
    reason: '最多 ' + unnamed + ' 個控制項缺少名稱，' + missing + ' 張圖片缺少替代文字屬性' }
  if (overflow && result.responsive?.pass === true)
    result.responsive = { pass: false, reason: '頁面水平溢出 ' + overflow + ' px' }
  return result
}
