// Materialize first-party trials and compute scores independently of report presentation.
import { dashboard, profile, recovery } from './case-catalog.ts'
import { factoryProgress, type TrialRecord } from './schedule.ts'
import { caseDirectory, normalizeCapture, normalizeReplay, originalWebChecks } from './compat.ts'
import { browserChecks, measured, websiteWeights, type WebMetrics } from './website.ts'
import { type Arm, checkBenchmark, hash, health, indicator, mean, sameChecks, summarizeCase, validateTrialIdentities } from './grading.ts'
import { readScreens, type UnattemptedViewports, type Screens } from './screens.ts'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { interactive, journeyChecks, type Journey } from './measure.ts'
import { verifiedExport } from './versions.ts'
import { evidenceDir, traceReader, workflowCheck, workflowIndicator, stopLabels, type StopReason, type Chain } from './traces.ts'
import { gradeRouting, routingRun, skillNames, type RoutingGroup } from './diagnostics.ts'
import { usageTotals, type Usage } from './usage.ts'

export { arms, hash, health, indicator, questions } from './grading.ts'

export type Grade = {
  name: string, weight: number, passed: boolean | null, explanation: string,
  evidence?: string, scored?: boolean, builtInPassed?: boolean | null, judgeVotes?: boolean[]
}
export type Trial = TrialRecord & {
  designReview?: string
  traceId?: string, logSha256?: string, stopReason?: StopReason
  usage?: Usage
  score: number | null, passed: boolean | null, error?: string, skippedPaidGraders?: boolean, graders: Grade[]
  outcomePassed?: boolean, chain?: Check, screens?: Screens, unattemptedViewports?: UnattemptedViewports, reply?: string
}
export type Case = {
  name: string, runsPerCase: number, expectedRuns?: number, promptMarkdown: string, aggregates?: unknown,
  routing?: { skill: string, group: RoutingGroup },
  part?: Part, expectedChain?: string,
  graders: { name: string, type: string, config: { criteria?: string } }[],
  arms: { with: Trial[], without?: Trial[] }
}
type Check = { pass: boolean, reason: string }
export type ReviewContext = {
  diagnostic?: 'routing'
  judgeContext?: 'fresh' | 'shared'
  skillsCommit?: string, skillsTree?: string, settings?: string
  tool: string, toolVersion?: string, agent: string, mode: string, commit: string, dirty: boolean,
  expected: Record<string, number>, verdicts: Record<string, Record<string, Check>>
}
export type Result = {
  setupIssues?: string[]
  context?: Pick<Metadata, 'skillsCommit' | 'settings' | 'comparedCommit' | 'comparison' | 'previous'>
  claudeVersion?: string, startedAt: string, partial: boolean, aggregates?: unknown,
  // Local and hosted delivery evidence must never share a baseline.
  suite: { ablation: string, judgeModel: string | null, tool?: string, toolVersion?: string, agentModel?: string,
    judgeContext?: ReviewContext['judgeContext'],
    schedule?: 'paired-v1', delivery?: 'local' | 'github', markerHash?: string, skillsTree?: string, expected?: Record<string, number>,
    benchmark?: string, revision?: number, datasetHash?: string }, cases: Case[]
}
type Evidence = TrialRecord & { reply?: string, error?: string, stopReason?: StopReason, checks: Record<string, Check>, usage?: Usage,
  webMetrics?: WebMetrics, designReview?: string,
  journey?: Journey, traceId?: string, unattemptedViewports?: UnattemptedViewports }
type TrialSession = ReviewContext & {
  delivery?: 'local' | 'github'
  routingTarget?: string
  format: 'estack-trials-v1', startedAt: string, benchmark?: string, part?: Part,
  trials: Record<string, Partial<Record<Arm, Evidence[]>>>
}
const root = import.meta.dirname
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))

export const partLabels = { workflow: 'Workflow · 技能串聯與成果', build: 'Build · GitHub 專案看板', ui: 'UI · 個人網站' }
type Part = keyof typeof partLabels
type Benchmark = { id: string, revision: number, cases: Record<string, string[]>, checks: Record<string, string>, chains: Record<string, Chain> }
function partOf(spec: Benchmark, name: string): Part | undefined {
  if (name === health) return
  if (name === dashboard) return 'build'
  if (name === profile) return 'ui'
  if (Object.hasOwn(spec.chains, name)) return 'workflow'
  throw Error('缺少 Workflow 技能串聯規則 ' + name)
}

function matchesFactoryPlan(spec: Benchmark, mode: string, part: Part | undefined, expected: Record<string, number>) {
  const names = Object.keys(spec.cases).filter(n => n === health || !part || partOf(spec, n) === part)
  return Object.keys(expected).length === names.length && names.every(name =>
    expected[name] === (mode === 'none' || name === health ? 1 : 3))
}

function benchmarkFor(session: TrialSession): Benchmark | undefined {
  if (!checkBenchmark(session.benchmark)) {
    if (session.part !== undefined) throw Error('指定分項時必須選擇評測版本')
    return
  }
  const spec: Benchmark = read(join(root, 'factory-v1.json'))
  if (session.part !== undefined && !Object.hasOwn(partLabels, session.part)) throw Error('未知的評測部分')
  if (!matchesFactoryPlan(spec, session.mode, session.part, session.expected))
    throw Error('factory-v1 的案例清單或執行次數不符')
  return spec
}

// Hosts without a native aggregate can supply replies and observed checks.
// Read the rubric from the checkout so an omitted check cannot improve a score.
function markdown(path: string) {
  const parts = readFileSync(path, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/)
  if (!parts) throw Error('無法讀取評估定義 ' + path)
  return { header: parts[1], body: parts[2].trim() }
}

function trialReply(t: Evidence, twoTurns: boolean) {
  if (!twoTurns) return t.reply
  if (t.journey?.firstReply && t.reply?.trim()) return '第一輪\n' + t.journey.firstReply + '\n\n第二輪\n' + t.reply
}

function journeyEvidence(name: string, t: Evidence, delivery?: string) {
  const checks = journeyChecks(name, t.journey)
  if (name === recovery && (delivery === 'github') !== !!t.journey?.pulls) delete checks['pr-ci']
  return { ...checks, verified: t.checks?.verified }
}

function settingsIssue({ mode, tool, agent, skillsCommit, skillsTree, settings, toolVersion }: ReviewContext) {
  if (mode !== 'none' && mode !== 'with-without') return 'mode 必須是 none 或 with-without'
  if (typeof tool !== 'string' || !tool.trim()) return '缺少執行工具 tool'
  if (typeof agent !== 'string' || !agent.trim()) return '缺少模型 agent'
  if (skillsCommit === undefined && skillsTree === undefined) return
  if (typeof settings !== 'string' || !settings.trim()) return '版本比較需要執行設定 settings'
  if (typeof toolVersion !== 'string' || !toolVersion.trim()) return '版本比較需要工具版本 toolVersion'
  if (agent.trim() === 'inherited') return '版本比較需要實際模型名稱 agent'
}

function caseGraders(name: string, dir: string, spec?: Benchmark) {
  const definitions = readdirSync(dir).filter(file => file.endsWith('.md')).sort().map(file => {
    const { header, body } = markdown(join(dir, file))
    const type = /^type:\s*(\w+)/m.exec(header)?.[1]
    const weight = Number(/^weight:\s*(\S+)/m.exec(header)?.[1] ?? 1)
    if (!type || !Number.isFinite(weight) || weight <= 0) throw Error('無效的評分規則 ' + file)
    return { name: file.slice(0, -3), type, weight, config: type === 'llm' ? { criteria: body } : {} }
  })
  const weights = websiteWeights(name)
  if (weights.size) {
    for (const id of measured) definitions.push({ name: id, type: 'measurement', weight: 1, config: {} })
    if (!sameChecks([...weights.keys()], definitions) || (spec && !sameChecks(spec.cases[name], definitions)))
      throw Error('網站評分項目與權重不符 ' + name)
    for (const g of definitions) g.weight = weights.get(g.name) ?? g.weight
  }
  // Both arms face the same acceptance criteria. Skill activations stay diagnostic.
  if (!spec) return definitions
  return spec.cases[name].map(id => {
    const local = definitions.find(g => g.name === id)
    if (local) return local
    if (!Object.hasOwn(spec.checks, id)) throw Error('缺少評分規則 ' + id)
    return { name: id, type: 'observation', weight: 1, config: { criteria: spec.checks[id] } }
  }).concat(definitions.filter(g => indicator(g.name)))
}

function sessionPlan(session: TrialSession) {
  const issue = settingsIssue(session)
  if (issue) throw Error('review.json ' + issue)
  if (session.judgeContext !== undefined && !['fresh', 'shared'].includes(session.judgeContext))
    throw Error('judgeContext 必須是 fresh 或 shared')
  const { expected, trials, verdicts } = session
  for (const [key, value] of Object.entries({ expected, trials, verdicts })) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('review.json 缺少有效的 ' + key + ' 物件')
  }
  const names = Object.keys(expected)
  if (!names.length || Object.values(expected).some(n => !Number.isSafeInteger(n) || n < 1))
    throw Error('review.json 的 expected 必須列出案例和每組執行次數（正整數）')
  if (new Set(names.map(caseDirectory)).size !== names.length) throw Error('案例重複，請勿同時指定新舊編號')
  const delivery = Object.hasOwn(expected, recovery) ? session.delivery ?? 'local' : undefined
  if (delivery && delivery !== 'local' && delivery !== 'github') throw Error('未知的交付模式')
  if (Object.hasOwn(session, 'datasetHash')) throw Error('題庫識別碼由專案案例自動計算')
  const spec = benchmarkFor(session)
  if (session.diagnostic !== undefined && session.diagnostic !== 'routing') throw Error('未知的診斷類型')
  if (session.routingTarget !== undefined && !session.diagnostic) throw Error('請指定 routing 診斷')
  if (session.diagnostic && (spec || session.mode !== 'none')) throw Error('診斷僅使用啟用技能的單組測試')
  for (const name of Object.keys(trials)) {
    if (!Object.hasOwn(expected, name)) throw Error('包含未選取的案例 ' + name)
  }
  return { names: names.sort(), delivery, spec }
}

export function nextTrial(session: TrialSession, runDir: string) {
  if (!sessionPlan(session).spec) throw Error('--next 僅適用於 Factory')
  verifiedExport(session, runDir)
  const result = factoryProgress(session.expected, session.trials, session.mode === 'with-without')
  if (result.issue) throw Error(result.issue)
  return result.next
}

export function fromSession(session: TrialSession, runDir?: string): Result {
  const { names, delivery, spec } = sessionPlan(session)
  const exported = verifiedExport(session, runDir)
  const routing = session.diagnostic && routingRun(session.routingTarget, session.expected, exported)
  const readTrace = traceReader(runDir)
  const catalog = routing ?? { visible: skillNames(exported), skillsTree: session.skillsTree }
  const available = routing ? new Set(routing.cases.keys()) : new Set(readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d+-/.test(d.name)).map(d => d.name))
  const cases = names.map(name => {
    const runsPerCase = session.expected[name]
    const routingCase = routing?.cases.get(name)
    const directory = caseDirectory(name)
    if (!available.has(directory)) throw Error('找不到案例 ' + name)
    const dir = join(root, directory, 'graders')
    const followup = interactive(name) ? readFileSync(join(root, directory, 'followup.md'), 'utf8').trim() : ''
    const firstPrompt = routingCase?.prompt ?? markdown(join(root, directory, 'prompt.md')).body
    const promptMarkdown = followup ? firstPrompt + '\n\n第二輪\n' + followup : firstPrompt
    const graders = routingCase
      ? routingCase.checks.map(name => ({ name, type: 'observation', weight: 1, config: {} }))
      : caseGraders(name, dir, spec)
    const chainRule = spec?.chains[name]
    const expectedChain = chainRule?.description
    function trials(arm: Arm): Trial[] {
      return (session.trials[name]?.[arm] ?? []).map((t, index) => {
        if (name === profile) t = normalizeCapture(t)
        const logged = t.stopReason !== undefined || (arm === 'with' && (routingCase || chainRule))
        const { trace, logSha256, error } = logged
          ? readTrace(name, index, firstPrompt, t, arm === 'with' ? catalog : { visible: [] }, arm) : {}
        const stopReason = trace && t.stopReason
        const chain = chainRule && arm === 'with' ? workflowCheck(chainRule, trace, t.checks?.['workflow-actions']) : undefined
        let observed: Record<string, { pass: boolean | null, reason: string } | undefined> = t.checks ?? {}
        if (routingCase) observed = gradeRouting(routingCase, trace, t.reply)
        else if (followup) observed = journeyEvidence(name, t, delivery)
        else if (name === profile || name === dashboard)
          observed = browserChecks(t.webMetrics, t.checks ?? {}, name === profile ? 'vite-build' : 'next-build')
        const reply = trialReply(t, Boolean(followup))
        const capture = name === profile && runDir ? readScreens(evidenceDir(runDir, name, arm + '-' + (index + 1))) : undefined
        return {
          designReview: (name === profile || name === dashboard) && typeof t.designReview === 'string'
            ? t.designReview.trim() || undefined : undefined,
          traceId: t.traceId, logSha256, stopReason, startedAt: t.startedAt, endedAt: t.endedAt,
          tool: t.tool, toolVersion: t.toolVersion, agent: t.agent,
          usage: t.usage && usageTotals([t]),
          score: null, passed: null, error: t.error || error || (capture?.state === 'invalid' ? '截圖不完整或含非一般檔案' : undefined),
          chain: stopReason && arm === 'with' && chainRule ? { pass: false, reason: stopLabels[stopReason] } : chain,
          reply: !graders.some(g => g.type === 'llm') ? reply : undefined,
          unattemptedViewports: name === profile ? t.unattemptedViewports : undefined,
          screens: capture?.state === 'captured' ? capture.screens : undefined,
          graders: graders.filter(g => arm === 'with' || !indicator(g.name)).map(g => {
            const check = chainRule && indicator(g.name) ? workflowIndicator(g.name, trace) : observed[g.name]
            const grade = { name: g.name, weight: g.weight }
            if (g.type === 'llm') return { ...grade, evidence: reply, passed: null,
              explanation: stopReason ? '已達執行上限，沒有最終回覆' : '等待評審' }
            if (typeof check?.pass === 'boolean' && typeof check.reason === 'string' && check.reason.trim())
              return { ...grade, passed: check.pass, explanation: check.reason }
            const reason = routingCase ? check?.reason : undefined
            return { ...grade, passed: null, explanation: error ?? reason ?? '未取得判定' }
          })
        }
      })
    }
    return { name, part: spec && partOf(spec, name), expectedChain, runsPerCase, promptMarkdown, graders,
      ...(routingCase && { routing: { skill: routingCase.skill, group: routingCase.group } }),
      arms: { with: trials('with'), without: trials('without') } }
  })
  const dataset = spec && {
    benchmark: spec.id, revision: spec.revision, datasetHash: hash([spec, cases.map(c => fingerprint(join(root, c.name))),
      ...['website.ts', 'browser-probe.ts'].map(file => readFileSync(join(root, file), 'utf8'))])
  }
  return { startedAt: session.startedAt, partial: false, cases,
    suite: { ...dataset, expected: { ...session.expected }, markerHash: routing?.markerHash,
      judgeContext: session.judgeContext,
      schedule: spec && session.mode === 'with-without' ? 'paired-v1' : undefined,
      skillsTree: session.skillsTree, ...(delivery ? { delivery } : {}),
      ablation: session.mode, judgeModel: null, tool: session.tool, toolVersion: session.toolVersion, agentModel: session.agent } }
}

// Keep the original selection independent of the recorded trials, including for routing.
function matchesSavedPlan({ cases, suite }: Result) {
  const expected = suite.expected
  const runs = (c: Case) => c.expectedRuns ?? c.runsPerCase
  if (expected && (Object.keys(expected).length !== cases.length || cases.some(c => expected[c.name] !== runs(c))))
    return false
  if (!suite.benchmark) return true
  // Pre-plan Factory v1 reports can still be checked against the fixed selection.
  const spec: Benchmark = read(join(root, 'factory-v1.json'))
  if (suite.revision === undefined) Object.assign(spec.cases, originalWebChecks)
  else if (suite.revision !== spec.revision) return false
  const parts = new Set(cases.map(c => c.part).filter(Boolean))
  const part = parts.size === 1 ? [...parts][0] : undefined
  const counts = Object.fromEntries(cases.map(c => [c.name, runs(c)]))
  return matchesFactoryPlan(spec, suite.ablation, part, counts) && cases.every(c =>
    c.part === partOf(spec, c.name) && Boolean(c.expectedChain) === (c.part === 'workflow') &&
    sameChecks(spec.cases[c.name], c.graders))
}

export function evaluate(input: Result, review?: ReviewContext) {
  checkBenchmark(input.suite.benchmark)
  const data = structuredClone(input)
  if (!Array.isArray(data.cases) || !data.cases.length || !['none', 'with-without'].includes(data.suite.ablation))
    throw Error('缺少可用的案例或對照設定')
  const paired = data.suite.ablation === 'with-without'
  const issues = new Set(data.setupIssues)
  if (data.partial) issues.add('執行中斷')
  const names = new Set(data.cases.map(c => c.name))
  if (names.size !== data.cases.length) issues.add('案例重複')
  if (!matchesSavedPlan(data)) issues.add('案例清單、分組或執行次數與原定計畫不符')
  else if (data.suite.schedule !== undefined || (paired && data.suite.benchmark && data.suite.expected)) {
    const recorded = Object.fromEntries(data.cases.map(c => [c.name, c.arms]))
    if (data.suite.schedule !== 'paired-v1' || !data.suite.expected || !paired || !data.suite.benchmark)
      issues.add('配對計畫無效')
    else {
      const progress = factoryProgress(data.suite.expected, recorded, true)
      if (progress.issue || progress.next) issues.add(progress.issue ?? '配對試驗尚未完成')
    }
  }
  if (!review) normalizeReplay(data)
  const evidenceKeys = validateTrialIdentities(data)
  if (review) {
    const issue = settingsIssue(review)
    if (issue) issues.add(issue)
    if (review.mode !== data.suite.ablation || (data.suite.agentModel && data.suite.agentModel !== review.agent) ||
        (data.suite.tool && data.suite.tool !== review.tool)) issues.add('執行與評分設定不一致')
    for (const name of Object.keys(review.expected)) if (!names.has(name)) issues.add('缺少 ' + name)
    delete data.aggregates
    data.suite.tool = review.tool
    data.suite.toolVersion = review.toolVersion ?? data.suite.toolVersion ?? data.claudeVersion
    data.suite.agentModel = data.suite.judgeModel = review.agent
  }
  // Global setup failures invalidate every part. Missing observations below affect only that part.
  if (issues.size) data.setupIssues = [...issues]
  const setupValid = !issues.size
  const rows = data.cases.map(c => summarizeCase(c, data.suite, issues, review))
  const tasks = rows.filter(r => r.name !== health)
  const complete = !issues.size
  const gate = rows.find(r => r.name === health)
  const healthy = setupValid && gate?.ok
  const parts = (Object.keys(partLabels) as Part[]).flatMap(part => {
    const group = tasks.filter(r => r.part === part)
    if (!group.length) return []
    const count = group.reduce((n, r) => n + (r.with?.count ?? 0), 0)
    const pass = group.reduce((n, r) => n + (r.with?.pass ?? 0), 0)
    const recorded = group.every(r => r.with && (!paired || r.without))
    return [{ part, pass, count, rate: healthy && recorded && count ? pass / count : null }]
  })
  const score = complete && tasks.length && !parts.length ? mean(tasks.map(r => r.with!.score)) : null
  const baseline = score !== null && paired ? mean(tasks.map(r => r.without!.score)) : null
  const passed = tasks.filter(r => r.ok).length
  const exit = !complete ? 2 : passed === tasks.length ? 0 : 1
  const usage = { with: usageTotals(data.cases.flatMap(c => c.arms.with ?? [])),
    without: usageTotals(data.cases.flatMap(c => c.arms.without ?? [])) }
  return { data, evidenceKeys,
    summary: { rows, parts, usage, issues: [...issues], score, baseline, passed, total: tasks.length, exit } }
}

export type Summary = ReturnType<typeof evaluate>['summary']
export type Metadata = {
  source: 'live' | 'import', startedAt: string, skillsTree?: string, checkoutHash?: string
  evidenceKeys?: string[]
  comparison?: {
    version?: number, score: number | null, rows: { name: string, score?: number }[]
    usage?: Usage, parts: Summary['parts']
  }
  markerHash?: string, skillsCommit?: string, comparedCommit?: string, settings?: string
  created: string, comparisonKey: string | null, previous: string | null, summary: Summary,
  commit?: string, dirty?: boolean, agent?: string, judge: string | null, tool?: string, toolVersion?: string
}

// Only fingerprint known project directories. Imported case names never select files.
export function fingerprint(dir: string) {
  return hash(readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
    .map(f => join(f.parentPath, f.name).slice(dir.length + 1)).sort()
    .map(name => [name, readFileSync(join(dir, name), 'base64')]))
}
