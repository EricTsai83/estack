// Offline report storage, comparison and CLI. The active host runs the trials.
import { caseDirectory, comparisonVersion } from './compat.ts'
import { runCli } from './cli.ts'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { acceptanceSources, health, previews, profile, siteFramework } from './case-catalog.ts'
import { verifyRevision } from './versions.ts'
import { checkFixtureRuntime } from './measure.ts'
import { evaluate, fingerprint, fromSession, hash, nextTrial, questions, type Metadata, type Result, type ReviewContext } from './scoring.ts'
import { render } from './render.ts'

export { evaluate, fromSession, questions, render }

const root = import.meta.dirname
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))

function comparisonKey(data: Result, review: ReviewContext) {
  if (!data.suite.toolVersion || review.agent === 'inherited') return null
  const selected = new Set(data.cases.map(c => caseDirectory(c.name)))
  const cases = review.diagnostic || data.suite.datasetHash ? [] : readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d+-/.test(d.name) && selected.has(d.name))
    .map(d => [d.name, fingerprint(join(root, d.name))]).sort()
  const files = ['report.ts', 'case-catalog.ts', 'scoring.ts', 'grading.ts', 'compat.ts', 'usage.ts', 'versions.ts', 'traces.ts', 'schedule.ts']
  if (review.diagnostic) {
    if (!data.suite.markerHash || !data.cases.every(c => c.routing)) return null
    files.push('diagnostics.ts', 'requests.ts', '_fixtures/cart.sh')
  } else {
    if (!data.suite.datasetHash && cases.length !== selected.size) return null
    files.push('measure.ts')
    // An init script may use a shared fixture outside its own case directory.
    for (const name of selected) {
      const init = join(root, name, 'init.sh')
      if (!existsSync(init)) continue
      for (const file of readFileSync(init, 'utf8').match(/_fixtures\/[a-z-]+\.sh/g) ?? [])
        if (!files.includes(file)) files.push(file)
    }
    if (selected.has(health)) files.push('health.ts')
    if (data.cases.some(c => c.expectedChain)) files.push('diagnostics.ts')
    if (selected.has(profile)) files.push('screens.ts')
    if ([...selected].some(id => siteFramework.has(id))) files.push('website.ts', 'browser-probe.ts')
    if (previews.some(name => selected.has(name))) files.push('FACTORY.md')
    const sources = new Set(Object.entries(acceptanceSources).flatMap(([id, deps]) => selected.has(id) ? deps : []))
    for (const source of sources) if (!selected.has(source)) files.push(source + '/acceptance.ts')
  }
  const scoring = files.map(f => hash(readFileSync(join(root, f), 'utf8')))
  return hash([scoring, data.suite.toolVersion, data.suite.judgeContext, review.settings, data.suite.benchmark, data.suite.delivery,
    review.tool, review.agent, review.mode, data.suite.datasetHash, cases,
    data.cases.map(c => [c.name, c.expectedRuns, c.promptMarkdown, c.graders]).sort()])
}

function previousRun(dir: string, key: string | null, startedAt: string, evidenceKeys?: string[]): Metadata | undefined {
  if (!key || !Number.isFinite(Date.parse(startedAt)) || !existsSync(dir)) return
  const current = new Set(evidenceKeys)
  let latest: Metadata | undefined
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    try {
      const m = read(join(dir, d.name, 'metadata.json'))
      if (!(Date.parse(m.startedAt) < Date.parse(startedAt))) continue
      if (evidenceKeys && (!Array.isArray(m.evidenceKeys) || m.evidenceKeys.some((id: string) => current.has(id)))) continue
      if (m.comparisonKey === key && [0, 1].includes(m.summary.exit) && Array.isArray(m.summary.rows) &&
          Number.isFinite(Date.parse(m.created)) && (!latest || Date.parse(latest.startedAt) < Date.parse(m.startedAt))) latest = m
    } catch { /* Unfinished or older runs cannot supply a comparison. */ }
  }
  return latest
}


type ReportOptions = { review?: ReviewContext, out?: string, base?: string, compare?: string }

export function report(input: Result, options: ReportOptions = {}) {
  const { review, out, base = join(root, 'results'), compare } = options
  const { data, summary, evidenceKeys } = evaluate(input, review)
  const created = new Date().toISOString()
  const dir = out ?? join(base, created.replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8))
  const key = review && summary.exit !== 2 ? comparisonKey(data, review) : null
  if (review && (review.skillsTree !== data.suite.skillsTree || Boolean(review.skillsCommit) !== Boolean(review.skillsTree)))
    throw Error('缺少已驗證的版本資料')
  if (review?.skillsCommit) verifyRevision(review)
  const previous: Metadata | undefined = compare
    ? read(join(compare, 'metadata.json'))
    : previousRun(base, key, data.startedAt, evidenceKeys)
  if (compare) {
    if (!previous || ![0, 1].includes(previous.summary.exit) || summary.exit === 2) throw Error('版本比較需要兩份完整報告')
    if (!data.suite.toolVersion || review?.agent === 'inherited') throw Error('版本比較需要工具版本與模型名稱')
    if (!review?.settings?.trim() || review.settings !== previous.settings) throw Error('版本比較需要相同的執行設定')
    if (!key || previous.comparisonKey !== key) throw Error('版本比較的題目、評分規則或執行條件不一致')
    if (data.suite.markerHash && (!previous.markerHash || previous.markerHash === data.suite.markerHash))
      throw Error('版本比較需要不同的技能觸發設定')
    if (!previous.skillsCommit || !review.skillsCommit ||
        previous.skillsCommit === review.skillsCommit || previous.skillsTree === review.skillsTree)
      throw Error('版本比較需要兩個不同的技能版本')
    verifyRevision({ skillsCommit: previous.skillsCommit, skillsTree: previous.skillsTree })
    // Every versioned trial has an ID. Only some trials (including stops) also have a log.
    const prior = previous.evidenceKeys
    if (!Array.isArray(prior) || !prior.every(key => typeof key === 'string') || !evidenceKeys)
      throw Error('版本比較缺少試驗紀錄')
    const used = new Set(prior)
    const trialCount = (keys: string[]) => keys.filter(key => key.startsWith('id:')).length
    if (used.size !== prior.length || trialCount(prior) !== trialCount(evidenceKeys) || evidenceKeys.some(key => used.has(key)))
      throw Error('兩版必須使用獨立的試驗 ID 及原始紀錄')
  }
  if (review) data.context = {
    comparison: previous ? { version: comparisonVersion, score: previous.summary.score, parts: previous.summary.parts,
      usage: previous.summary.usage?.with, rows: previous.summary.rows.map(r => ({ name: r.name, score: r.with?.score })) } : undefined,
    skillsCommit: review?.skillsCommit, settings: review?.settings, comparedCommit: compare ? previous?.skillsCommit : undefined,
    previous: previous?.created ?? null
  }
  const { skillsCommit, settings, comparedCommit, comparison } = data.context ?? {}
  const meta: Metadata = {
    markerHash: data.suite.markerHash, evidenceKeys, skillsCommit, settings, comparedCommit, comparison,
    created, startedAt: data.startedAt, summary, comparisonKey: key, previous: data.context?.previous ?? null,
    tool: data.suite.tool ?? (data.claudeVersion ? 'Claude Code' : undefined),
    toolVersion: data.suite.toolVersion ?? data.claudeVersion,
    agent: data.suite.agentModel, judge: data.suite.judgeModel, commit: review?.commit, dirty: review?.dirty,
    source: review ? 'live' : 'import', skillsTree: review?.skillsTree,
    checkoutHash: review && !review.skillsTree && !data.suite.markerHash ? fingerprint(join(root, '..', 'skills')) : undefined
  }
  const files = {
    ...render(data, meta),
    'results.json': JSON.stringify(data, null, 2), 'metadata.json': JSON.stringify(meta, null, 2)
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (Object.keys(files).some(name => existsSync(join(dir, name)))) throw Error('報告已存在，請使用新目錄')
  for (const [name, content] of Object.entries(files))
    writeFileSync(join(dir, name), content, { flag: 'wx', mode: 0o600 })
  return { dir, summary }
}

// One coordinator owns review.json. Reserve before returning a start instruction.
function startTrial(path: string) {
  if (basename(path) !== 'review.json' || !lstatSync(path).isFile()) throw Error('--start 需要一般檔案 review.json')
  const original = readFileSync(path, 'utf8')
  const session = JSON.parse(original)
  if (session.format !== 'estack-trials-v1') throw Error('需要實測紀錄')
  const slot = nextTrial(session, dirname(path))
  if (slot?.action !== 'start') return slot
  const { agent, tool, toolVersion } = session
  const entry = { startedAt: new Date().toISOString(), agent, tool, toolVersion, checks: {} }
  const arms = session.trials[slot.name] ??= {}
  const trials = arms[slot.arm] ??= []
  trials.push(entry)
  const lock = path + '.lock'
  writeFileSync(lock, JSON.stringify(session, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  try {
    if (readFileSync(path, 'utf8') !== original) throw Error('登記期間紀錄已變更，請重新確認')
    renameSync(lock, path)
  } catch (error) {
    unlinkSync(lock)
    throw error
  }
  return { ...slot, startedAt: entry.startedAt }
}

runCli(import.meta, () => {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    next: { type: 'boolean' }, start: { type: 'boolean' }, questions: { type: 'boolean' },
    review: { type: 'string' }, out: { type: 'string' }, compare: { type: 'string' }
  } })
  const { compare, review: reviewFile } = values
  const actions = [values.next, values.start, values.questions].filter(Boolean).length
  if (positionals.length !== 1 || actions > 1 || (actions && (reviewFile || values.out || compare)))
    throw Error('node evals/report.ts INPUT.json [--next | --start | --questions | --review FILE | --compare BASE] [--out RUN]')
  if (values.start) return console.log(JSON.stringify(startTrial(positionals[0])))
  const file = read(positionals[0])
  const session = file.format === 'estack-trials-v1' ? file : undefined
  if (values.next) {
    if (!session) throw Error('--next 需要 review.json')
    return console.log(JSON.stringify(nextTrial(session, dirname(positionals[0]))))
  }
  const needsEvidence = file.suite?.markerHash || file.suite?.skillsTree || file.suite?.benchmark ||
    file.cases?.some((c: { routing?: unknown }) => c.routing)
  if (!session && (compare || (reviewFile && needsEvidence)))
    throw Error('請用實測紀錄進行比較或技能觸發診斷')
  if (session && reviewFile) throw Error('實測紀錄已包含評審結果')
  const input: Result = session ? fromSession(session, dirname(positionals[0])) : file
  if (values.questions) {
    if (input.cases.some(c => Object.hasOwn(acceptanceSources, caseDirectory(c.name)))) checkFixtureRuntime()
    for (const item of questions(input)) console.log(JSON.stringify(item))
  } else {
    const { dir, summary } = report(input, { review: reviewFile ? read(reviewFile) : session, out: values.out, compare })
    console.log(dir)
    process.exitCode = summary.exit
  }
})
