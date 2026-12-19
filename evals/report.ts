// Offline only. The /eval skill owns execution, model calls and cleanup.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { caseTitle, checkTitle, esc, replyHtml } from './report-content.ts'
import { parseArgs } from 'node:util'

type Arm = 'with' | 'without'
type Grade = {
  name: string, weight: number, passed: boolean | null, explanation: string,
  evidence?: string, scored?: boolean, builtInPassed?: boolean | null, judgeVotes?: boolean[]
}
type Trial = {
  score: number | null, passed: boolean | null, error?: string, skippedPaidGraders?: boolean, graders: Grade[]
  chain?: Check, screens?: { desktop: string, mobile: string }, reply?: string
}
type Case = {
  name: string, runsPerCase: number, expectedRuns?: number, promptMarkdown: string, aggregates?: unknown,
  part?: Part, expectedChain?: string,
  graders: { name: string, type: string, config: { criteria?: string } }[],
  arms: { with: Trial[], without?: Trial[] }
}
type Check = { pass: boolean, reason: string }
type Review = {
  tool: string, toolVersion?: string, agent: string, mode: string, commit: string, dirty: boolean,
  expected: Record<string, number>, verdicts: Record<string, Record<string, Check>>
}
type Result = {
  claudeVersion?: string, startedAt: string, partial: boolean, aggregates?: unknown,
  suite: { ablation: string, judgeModel: string | null, tool?: string, toolVersion?: string, agentModel?: string,
    benchmark?: string, datasetHash?: string }, cases: Case[]
}
type Evidence = { reply?: string, error?: string, checks: Record<string, Check> }
type Session = Review & {
  format: 'estack-trials-v1', startedAt: string, benchmark?: string, part?: Part,
  trials: Record<string, Partial<Record<Arm, Evidence[]>>>
}
const root = import.meta.dirname
const health = '00-sandbox-health'
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const indicator = (name: string) => /^(trigger|read)-/.test(name)
const mean = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0) / numbers.length
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const arms: Arm[] = ['with', 'without']

const partLabels = { workflow: '技能串聯與成果', build: 'GitHub 專案看板', ui: '個人網站 UI' }
type Part = keyof typeof partLabels
type Benchmark = { id: string, cases: Record<string, string[]>, checks: Record<string, string>, chains: Record<string, string> }
function partOf(name: string): Part | undefined {
  if (name === health) return
  if (name === '14-github-dashboard') return 'build'
  if (name === '15-profile-site') return 'ui'
  return 'workflow'
}

function benchmarkFor(session: Session): Benchmark | undefined {
  if (session.benchmark === undefined && session.part === undefined) return
  const spec: Benchmark = read(join(root, 'factory-v1.json'))
  if (session.benchmark !== spec.id) throw Error('未知的評測版本')
  if (session.part !== undefined && !Object.hasOwn(partLabels, session.part)) throw Error('未知的評測部分')
  const names = Object.keys(spec.cases).filter(n => n === health || !session.part || partOf(n) === session.part)
  if (Object.keys(session.expected).length !== names.length || names.some(name =>
    session.expected[name] !== (session.mode === 'none' || name === health ? 1 : 3)))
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

export function fromSession(session: Session, runDir?: string): Result {
  const spec = benchmarkFor(session)
  const available = new Set(readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d+-/.test(d.name)).map(d => d.name))
  if (Object.keys(session.trials).some(name => !Object.hasOwn(session.expected, name)))
    throw Error('包含未選取的案例')
  const cases = Object.keys(session.expected).sort().map(name => {
    const runsPerCase = session.expected[name]
    if (!available.has(name)) throw Error('找不到案例 ' + name)
    const dir = join(root, name, 'graders')
    const promptMarkdown = markdown(join(root, name, 'prompt.md')).body
    const definitions = readdirSync(dir).filter(file => file.endsWith('.md')).sort().map(file => {
      const { header, body } = markdown(join(dir, file))
      const type = /^type:\s*(\w+)/m.exec(header)?.[1]
      const weight = Number(/^weight:\s*(\S+)/m.exec(header)?.[1] ?? 1)
      if (!type || !Number.isFinite(weight) || weight <= 0) throw Error('無效的評分規則 ' + file)
      return { name: file.slice(0, -3), type, weight, config: type === 'llm' ? { criteria: body } : {} }
    })
    // Both arms face the same acceptance criteria. Skill activations stay diagnostic.
    const graders = spec ? spec.cases[name].map(id => {
      const local = definitions.find(g => g.name === id)
      if (local) return local
      if (!Object.hasOwn(spec.checks, id)) throw Error('缺少評分規則 ' + id)
      return { name: id, type: 'observation', weight: 1, config: { criteria: spec.checks[id] } }
    }).concat(definitions.filter(g => indicator(g.name))) : definitions
    const expectedChain = spec?.chains[name]
    function trials(arm: Arm): Trial[] {
      return (session.trials[name]?.[arm] ?? []).map((t, index) => ({
        score: null, passed: null, error: t.error,
        chain: expectedChain && arm === 'with' ? t.checks?.['skill-chain'] : undefined,
        reply: !graders.some(g => g.type === 'llm') ? t.reply : undefined,
        screens: name === '15-profile-site' && runDir ? readScreens(join(runDir, 'raw', name, arm + '-' + (index + 1))) : undefined,
        graders: graders.filter(g => arm === 'with' || !indicator(g.name)).map(g => {
          const check = t.checks?.[g.name]
          const valid = g.type !== 'llm' && typeof check?.pass === 'boolean' &&
            typeof check.reason === 'string' && check.reason.trim()
          return { name: g.name, weight: g.weight, evidence: g.type === 'llm' ? t.reply : undefined,
            passed: valid ? check.pass : null, explanation: valid ? check.reason : '未取得判定' }
        })
      }))
    }
    return { name, part: spec && partOf(name), expectedChain, runsPerCase, promptMarkdown, graders, arms: { with: trials('with'), without: trials('without') } }
  })
  const dataset = spec && { benchmark: spec.id, datasetHash: hash([spec, cases.map(c => fingerprint(join(root, c.name)))]) }
  return { startedAt: session.startedAt, partial: false, cases,
    suite: { ...dataset, ablation: session.mode, judgeModel: null, tool: session.tool, toolVersion: session.toolVersion, agentModel: session.agent } }
}

function readScreens(dir: string) {
  function png(file: string, width: number, height: number) {
    const path = join(dir, file)
    if (!existsSync(path)) return
    const bytes = readFileSync(path)
    if (bytes.length < 33 || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
        bytes.toString('ascii', 12, 16) !== 'IHDR' || bytes.readUInt32BE(16) !== width ||
        bytes.readUInt32BE(20) < height || bytes.toString('ascii', bytes.length - 8, bytes.length - 4) !== 'IEND') return
    return bytes.toString('base64')
  }
  const desktop = png('desktop.png', 1440, 900)
  const mobile = png('mobile.png', 390, 844)
  return desktop && mobile ? { desktop, mobile } : undefined
}

function question(c: Case, arm: Arm, i: number, trial: Trial) {
  const criteria = Object.fromEntries(c.graders.filter(g => g.type === 'llm').map(g => [g.name, g.config.criteria]))
  const reply = trial.graders.find(g => Object.hasOwn(criteria, g.name) && g.evidence?.trim())?.evidence
  if (!reply || trial.error || trial.skippedPaidGraders || !Object.keys(criteria).length ||
      Object.values(criteria).some(value => !value?.trim())) return
  const prompt = c.promptMarkdown
  return { id: hash([c.name, arm, i, prompt, criteria, reply]).slice(0, 16), prompt, reply, criteria }
}

export function questions(data: Result) {
  const items = []
  for (const c of data.cases) for (const arm of arms) {
    for (const [i, trial] of (c.arms[arm] ?? []).entries()) {
      const item = question(c, arm, i, trial)
      if (item) items.push(item)
    }
  }
  return items.sort((a, b) => a.id.localeCompare(b.id))
}

function grade(c: Case, arm: Arm, i: number, t: Trial, review: Review) {
  const item = question(c, arm, i, t)
  const votes = item && review.agent ? review.verdicts[item.id] : undefined
  for (const g of t.graders) {
    g.scored = !indicator(g.name)
    if (!c.graders.some(def => def.name === g.name && def.type === 'llm')) continue
    if (g.passed != null) g.builtInPassed = g.passed
    delete g.judgeVotes
    const vote = votes?.[g.name]
    const valid = typeof vote?.pass === 'boolean' && typeof vote.reason === 'string' && vote.reason.trim()
    g.passed = valid ? vote.pass : null
    g.explanation = valid ? vote.reason : '缺少回覆或評審判定'
  }
  const scored = t.graders.filter(g => g.scored)
  const missing = c.graders.some(def => !indicator(def.name) && !scored.some(g => g.name === def.name))
  const total = scored.reduce((sum, g) => sum + g.weight, 0)
  if (missing || t.error || !total || scored.some(g => typeof g.passed !== 'boolean' || !(g.weight > 0))) {
    t.passed = t.score = null
    return
  }
  t.score = scored.reduce((sum, g) => sum + (g.passed ? g.weight : 0), 0) / total
  t.passed = scored.every(g => g.passed)
}

export function evaluate(input: Result, review?: Review) {
  const data = structuredClone(input)
  if (!Array.isArray(data.cases) || !data.cases.length || !['none', 'with-without'].includes(data.suite.ablation))
    throw Error('缺少可用的案例或對照設定')
  const paired = data.suite.ablation === 'with-without'
  const issues = new Set<string>()
  if (data.partial) issues.add('執行中斷')
  const names = new Set(data.cases.map(c => c.name))
  if (names.size !== data.cases.length) issues.add('案例重複')
  if (review) {
    if (!review.tool || !review.agent || review.mode !== data.suite.ablation) issues.add('工具、模型或對照設定不完整')
    if ((data.suite.agentModel && data.suite.agentModel !== review.agent) ||
        (data.suite.tool && data.suite.tool !== review.tool)) issues.add('執行與評分設定不一致')
    for (const name of Object.keys(review.expected)) if (!names.has(name)) issues.add('缺少 ' + name)
    delete data.aggregates
    data.suite.tool = review.tool
    data.suite.toolVersion = review.toolVersion ?? data.suite.toolVersion ?? data.claudeVersion
    data.suite.agentModel = data.suite.judgeModel = review.agent
  }
  const setupValid = !issues.size
  const rows = data.cases.map(c => {
    if (review) delete c.aggregates
    // --runs overrides the prompt default without always changing runsPerCase.
    if (review) c.expectedRuns = review.expected[c.name]
    const count = review ? review.expected[c.name] : c.expectedRuns ?? c.runsPerCase
    if (!Number.isInteger(count) || count < 1 || (!paired && c.arms.without?.length))
      issues.add(c.name + ' 測試設定不符')
    function summarize(arm: Arm) {
      const trials = c.arms[arm] ?? []
      if (review) trials.forEach((t, i) => grade(c, arm, i, t, review))
      if (c.name === '15-profile-site' && trials.some(t => !t.screens)) {
        issues.add(c.name + ' (' + arm + ') 缺少有效的桌機或手機截圖')
        return null
      }
      if (arm === 'with' && c.expectedChain && trials.some(t =>
        typeof t.chain?.pass !== 'boolean' || typeof t.chain.reason !== 'string' || !t.chain.reason.trim())) {
        issues.add(c.name + ' 缺少技能串聯證據')
        return null
      }
      const invalid = trials.some(t => t.error || t.skippedPaidGraders || typeof t.passed !== 'boolean' ||
        typeof t.score !== 'number' || !(t.score >= 0 && t.score <= 1) || !t.graders.length ||
        t.graders.some(g => (!indicator(g.name) && typeof g.passed !== 'boolean') || g.explanation?.startsWith('not graded:')))
      if (invalid || !trials.length || trials.length !== count) {
        issues.add(c.name + ' (' + arm + ') 資料不完整')
        return null
      }
      const pass = trials.filter(t => t.passed).length
      if (c.name === health && pass < count) issues.add('環境檢查失敗')
      const score = data.suite.benchmark === 'factory-v1' ? pass / count : mean(trials.map(t => t.score!))
      return { score, pass, count }
    }
    const withPlugin = summarize('with')
    const without = paired ? summarize('without') : null
    const runs = c.arms.with ?? []
    const grades = runs.flatMap(t => t.graders)
    const routes = [...new Set(grades.filter(g => indicator(g.name)).map(g => g.name))].map(name => {
      const observed = grades.filter(g => g.name === name && typeof g.passed === 'boolean')
      return name + ' ' + (observed.length === runs.length ? observed.filter(g => g.passed).length + '/' + runs.length : '未觀測')
    })
    const failed = [...new Set(grades.filter(g => !indicator(g.name) && g.passed === false).map(g => g.name))]
    const chainPass = c.expectedChain ? runs.filter(t => t.chain?.pass && t.passed).length : undefined
    if (runs.some(t => t.chain?.pass === false)) failed.push('skill-chain')
    const ok = withPlugin && (!paired || without) && withPlugin.pass === withPlugin.count && (chainPass == null || chainPass === count)
    return { name: c.name, part: c.part, with: withPlugin, without, routes, failed, chainPass, ok }
  })
  const tasks = rows.filter(r => r.name !== health)
  const complete = !issues.size
  if (review && !complete && !data.suite.benchmark) data.partial = true
  const gate = rows.find(r => r.name === health)
  const healthy = setupValid && gate?.ok && (!paired || gate.without?.pass === gate.without?.count)
  const parts = (Object.keys(partLabels) as Part[]).flatMap(part => {
    const group = tasks.filter(r => r.part === part)
    if (!group.length) return []
    const count = group.reduce((n, r) => n + (r.with?.count ?? 0), 0)
    const pass = group.reduce((n, r) => n + (r.chainPass ?? r.with?.pass ?? 0), 0)
    const recorded = group.every(r => r.with && (!paired || r.without))
    return [{ part, pass, count, rate: healthy && recorded && count ? pass / count : null }]
  })
  const score = complete && tasks.length && !parts.length ? mean(tasks.map(r => r.with!.score)) : null
  const baseline = score !== null && paired ? mean(tasks.map(r => r.without!.score)) : null
  const passed = tasks.filter(r => r.ok).length
  const exit = !complete ? 2 : passed === tasks.length ? 0 : 1
  return { data, summary: { rows, parts, issues: [...issues], score, baseline, passed, total: tasks.length, exit } }
}

type Summary = ReturnType<typeof evaluate>['summary']
type Metadata = {
  created: string, comparisonKey: string | null, previous: string | null, summary: Summary,
  commit?: string, dirty?: boolean, skills?: string, agent?: string, judge: string | null, tool?: string, toolVersion?: string
}

// Only fingerprint known project directories. Imported case names never select files.
function fingerprint(dir: string) {
  return hash(readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
    .map(f => join(f.parentPath, f.name).slice(dir.length + 1)).sort()
    .map(name => [name, readFileSync(join(dir, name), 'utf8')]))
}

function comparisonKey(data: Result, review: Review) {
  const selected = new Set(data.cases.map(c => c.name))
  const cases = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() &&
    /^\d+-/.test(d.name) && selected.has(d.name)).map(d => [d.name, fingerprint(join(root, d.name))]).sort()
  if (cases.length !== selected.size || !data.suite.toolVersion || review.agent === 'inherited') return null
  return hash([hash(readFileSync(fileURLToPath(import.meta.url), 'utf8')), data.suite.toolVersion,
    review.tool, review.agent, review.mode, data.suite.datasetHash, cases,
    data.cases.map(c => [c.name, c.expectedRuns, c.promptMarkdown, c.graders]).sort()])
}

function previousRun(dir: string, key: string | null): Metadata | undefined {
  if (!key || !existsSync(dir)) return
  const matches: Metadata[] = []
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    try {
      const m = read(join(dir, d.name, 'metadata.json'))
      if (m.comparisonKey === key && m.summary.exit !== 2 && Array.isArray(m.summary.rows)) matches.push(m)
    } catch { /* Unfinished or older runs cannot supply a comparison. */ }
  }
  return matches.sort((a, b) => b.created.localeCompare(a.created))[0]
}


const md = (value: unknown) => esc(value).replace(/([\\|*_~\x60[\]()!])/g, '\\$1').replace(/[\r\n]+/g, ' ')
const percent = (x?: number | null) => x == null ? '—' : Number((100 * x).toFixed(1)) + '%'
function delta(a?: number | null, b?: number | null) {
  if (a == null || b == null) return '—'
  const diff = Number(((a - b) * 100).toFixed(1))
  return (diff > 0 ? '+' : '') + diff.toFixed(1) + ' pp'
}

const icon = (id: string) => `<svg aria-hidden="true" class="icon"><use href="#${id}"/></svg>`
const tone = (pass: boolean | null) => pass == null ? 'pending' : pass ? 'ok' : 'bad'
function mark(pass: boolean | null) {
  const label = pass == null ? '未判定' : pass ? '通過' : '未通過'
  return `<span class="mark ${tone(pass)}" role="img" aria-label="${label}">${icon(tone(pass))}</span>`
}
function gradeHtml(g: Grade) {
  const title = checkTitle(g.name)
  const id = title === g.name ? '' : `<code>${esc(g.name)}</code>`
  return `<li>${mark(g.passed)}<div><div class="check-title"><b>${esc(title)}</b>${id}</div>
    <p>${esc(g.explanation || '未提供判定理由')}</p></div></li>`
}

function trialHtml(t: Trial, id: string) {
  const scored = t.graders.filter(g => !indicator(g.name)).sort((a, b) => Number(a.passed) - Number(b.passed))
  const reply = t.reply ?? t.graders.find(g => g.evidence)?.evidence
  if (t.chain) scored.unshift({ name: 'skill-chain', explanation: t.chain.reason, passed: t.chain.pass, weight: 1 })
  const count = scored.filter(g => g.passed).length
  const screenshots = t.screens ? `<div class="screens">
    <figure><figcaption>桌機 · 1440 px</figcaption><img loading="lazy" alt="桌機版個人網站" src="data:image/png;base64,${esc(t.screens.desktop)}"></figure>
    <figure><figcaption>手機 · 390 px</figcaption><img loading="lazy" alt="手機版個人網站" src="data:image/png;base64,${esc(t.screens.mobile)}"></figure></div>` : ''
  const answerTab = reply ? `<input type="radio" name="${id}" id="${id}-answer" class="choice answer-tab">
    <label for="${id}-answer">${icon('chat')}AI 回覆</label>` : ''
  const answer = reply ? `<article class="answer">${replyHtml(reply)}
    <details class="raw"><summary>原始文字${icon('down')}</summary><pre>${esc(reply)}</pre></details></article>` : ''
  return `<div class="tabs">
    <input type="radio" name="${id}" id="${id}-grades" class="choice grades-tab" checked>
    <label for="${id}-grades">${icon('checks')}評分明細</label>${answerTab}
    <div class="check-count">${count} / ${scored.length} 通過</div>
    <div class="grades">${t.error ? '<p class="alert">' + esc(t.error) + '</p>' : ''}
    ${screenshots}<ul>${scored.map(gradeHtml).join('')}</ul></div>${answer}</div>`
}

function caseHtml(c: Case, row: Summary['rows'][number], i: number) {
  const runs = arms.flatMap(arm => (c.arms[arm] ?? []).map((trial, j) => ({ trial, arm, j })))
  const single = runs.length === 1
  const trials = runs.map(({trial, arm, j}, k) => {
    const content = trialHtml(trial, 'trial-' + i + '-' + k)
    if (single) return content
    const passed = trial.passed && trial.chain?.pass !== false
    return `<details class="trial" ${!passed && arm === 'with' ? 'open' : ''}><summary>
      ${mark(passed)}${arm === 'with' ? '有' : '無'} estack · 第 ${j + 1} 次
      <strong>${percent(trial.score)}</strong>${icon('down')}</summary>${content}</details>`
  }).join('')
  const routes = row.routes.map(route => {
    const split = route.lastIndexOf(' ')
    const name = route.slice(0, split)
    const reason = single ? runs[0].trial.graders.find(g => g.name === name)?.explanation : null
    const skill = name.replace(/^(trigger-|read-)/, '')
    return `<div class="route"><div><code>${esc(skill)}</code><span>${esc(route.slice(split + 1))}</span></div>
      <p>${esc(reason || (name.startsWith('trigger-') ? '技能啟用次數' : '工作站讀取次數'))}</p></div>`
  }).join('')
  return `<div class="case-body"><section class="panel trials">${trials || '<p class="alert">未取得執行紀錄</p>'}</section>
    <aside><section class="panel prompt"><h3>${icon('prompt')}測試問題</h3><p>${esc(c.promptMarkdown)}</p></section>
    ${c.expectedChain ? '<section class="panel prompt"><h3>預期流程</h3><p>' + esc(c.expectedChain) + '</p></section>' : ''}
    ${routes ? `<section class="panel routes"><h3>${icon('route')}技能觸發<small>個別紀錄</small></h3>${routes}</section>` : ''}
    </aside></div>`
}

function ring(score: number | null, label: string) {
  if (score == null) return ''
  return `<div class="ring">
    <svg viewBox="0 0 152 152" aria-hidden="true">
      <circle cx="76" cy="76" r="72" fill="none" stroke="currentColor" stroke-width="5" opacity=".36" pathLength="120" stroke-dasharray=".32 1.68"/>
      <circle cx="76" cy="76" r="60" fill="none" stroke="currentColor" stroke-width="9" opacity=".12"/>
      <circle cx="76" cy="76" r="60" fill="none" stroke="currentColor" stroke-width="9" pathLength="100"
        stroke-dasharray="${100 * score} 100" stroke-linecap="${score ? 'round' : 'butt'}" transform="rotate(-90 76 76)"/>
    </svg><div><b>${percent(score).slice(0,-1)}<span>%</span></b>${label}</div></div>`
}

export function render(data: Result, meta: Metadata, previous?: Metadata) {
  const { score, baseline, total, passed, rows, exit, issues } = meta.summary
  const status = ['全部通過', '部分案例未通過', '評估不完整'][exit]
  const source = meta.skills ? '同模型自評' : '匯入既有結果，保留原判定'
  const paired = data.suite.ablation === 'with-without'
  const single = rows.length === 1
  const count = data.cases.reduce((n, c) => n + (c.arms.with?.length ?? 0) + (c.arms.without?.length ?? 0), 0)
  const mode = paired ? '對照測試' : data.cases.every(c => (c.expectedRuns ?? c.runsPerCase) === 1) ? '快速測試' : '單組測試'
  const factory = data.suite.benchmark === 'factory-v1'
  const title = factory ? 'AI Factory 整體評測 · v1' : single ? caseTitle(rows[0].name) : total + ' 項技能案例評估'
  const tool = [meta.tool, meta.toolVersion].filter(Boolean).join(' ') || '未記錄'
  const model = (value?: string | null) => value === 'inherited' ? '沿用工作階段' : value ?? '未記錄'
  const date = Date.parse(data.startedAt)
  const timestamp = Number.isFinite(date) ? new Intl.DateTimeFormat('zh-TW', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short'
  }).format(date) : '未記錄時間'
  const info = {
    ...(factory ? { 題庫版本: data.suite.datasetHash ?? '未記錄' } : {}),
    執行工具: tool, 執行模型: model(meta.agent), 評分模型: model(meta.judge),
    測試時間: data.startedAt ?? '未記錄', 案例數: rows.length, 執行次數: count,
    ...(meta.commit ? { 版本: meta.commit + (meta.dirty ? '（有未提交變更）' : '') } : {}),
    ...(meta.previous ? { 上次報告: meta.previous } : {})
  }
  const note = [
    factory ? '技能串聯與成果須同時通過流程與任務檢查。工具和 UI 各自驗收。逐題對照只比較雙方共用的任務條件。' : '',
    score != null ? '各題等權，每次都通過才算整題通過。' : '',
    rows.some(r => r.name === health) ? '環境檢查不計分。' : '',
    paired ? '當次差異為有 estack 減去無 estack 的得分，單位為百分點（pp）。' : '本次只有啟用 estack 的結果，無法判斷使用技能帶來的差異。',
    previous ? '歷史比較只使用相同條件下有 estack 的得分。' : ''
  ].join('')
  const metrics = factory ? Object.fromEntries(meta.summary.parts.map(p => [partLabels[p.part],
    p.rate == null ? '資料不完整' : percent(p.rate) + ' · ' + p.pass + '/' + p.count])) : {
    ...(!single && score != null ? { 案例通過: passed + ' / ' + total } : {}),
    ...(baseline != null ? { '有 estack': percent(score), '無 estack': percent(baseline), 當次差異: delta(score, baseline) } : {}),
    ...(previous ? { 較上次: delta(score, previous.summary.score) } : {})
  }
  const lines = ['# ' + md(title), '', '**' + status + '**' + (score != null ? ' · ' + percent(score) : '') +
    ' · ' + mode + ' · ' + count + ' 次執行 · ' + source, '',
    ...issues.map(issue => '> ' + md(issue)), ...(factory ? Object.entries(metrics).map(([label, value]) => '- ' + label + '　' + value) : []), '', note, '']
  const sections = rows.map((row, i) => {
    const c = data.cases[i]
    const last = previous?.summary.rows.find(old => old.name === row.name)
    const pass = row.ok
    const difference = exit === 2 ? '—' : delta(row.with?.score, row.without?.score)
    const history = delta(row.with?.score, last?.with?.score)
    const content = caseHtml(c, row, i)
    if (single && count === 1) {
      const trial = c.arms.with?.[0] ?? c.arms.without?.[0]
      lines.push('## 測試問題', '', '> ' + md(c.promptMarkdown), '', '## 評分明細', '')
      for (const g of trial.graders.filter(g => !indicator(g.name))) {
        lines.push('- ' + (g.passed == null ? '未判定' : g.passed ? '✓' : '✗') +
          ' **' + md(checkTitle(g.name)) + '**　' + md(g.explanation))
      }
      if (row.routes.length) lines.push('', '## 技能觸發（不計分）', '', ...row.routes.map(r => '- ' + md(r)))
    } else {
      if (!i) {
        const cols = ['案例', '有 estack', ...(paired ? ['無 estack', '當次差異'] : []), ...(previous ? ['較上次'] : []), '未通過項目與技能觸發']
        lines.push('| ' + cols.join(' | ') + ' |', '| ' + cols.map(() => '---').join(' | ') + ' |')
      }
      const display = (a: typeof row.with) => a ? percent(a.score) + ' · ' + a.pass + '/' + a.count : '—'
      lines.push('| ' + [row.name, display(row.with), ...(paired ? [display(row.without), difference] : []),
        ...(previous ? [history] : []), [...row.failed, ...row.routes].join(' · ')].map(md).join(' | ') + ' |')
    }
    if (single) return content
    const bar = (a: typeof row.with, label: string) => `<span class="bar"><small>${label}</small>
      <b>${percent(a?.score)}</b>${a ? `<meter min="0" max="1" value="${a.score}" aria-label="${label}"></meter>` : ''}</span>`
    const change = (name: string, value: string) => `<span class="change ${value.startsWith('-') ? 'down' : value.startsWith('+') ? 'up' : ''}">
      <small>${name}</small><b>${value}</b></span>`
    return `<details class="case panel ${tone(pass)}"><summary>${mark(pass)}
      <span class="name"><b>${esc(caseTitle(row.name))}</b><small>${esc(row.name)}${row.with ? ' · ' + (row.chainPass ?? row.with.pass) + '/' + row.with.count + (row.chainPass != null ? ' 流程與成果通過' : ' 通過') : ' · 資料不完整'}</small></span>
      ${bar(row.with, '有 estack')}${paired ? bar(row.without, '無 estack') + change('當次差異', difference) : ''}
      ${previous ? change('較上次', history) : ''}${icon('down')}</summary>${content}</details>`
  })
  lines.push('', '## 執行資訊', '', ...Object.entries(info).map(([k, v]) => '- ' + k + '　' + md(v)), '')
  const failed = rows.filter(r => !r.ok).length
  const filter = !single && failed ? `<label class="filter"><input type="checkbox" id="failed">只看未通過或不完整（${failed}）</label>` : ''
  const fields: Record<string, string> = {
    status, mode, source, title: esc(title), timestamp: esc(timestamp), count: String(count),
    name: single ? esc(rows[0].name) : 'estack / eval', tone: ['ok', 'bad', 'pending'][exit],
    score: ring(score, factory ? '任務成功率' : '加權得分'), model: esc(model(meta.agent ?? meta.judge)), modelLabel: meta.agent ? '執行模型' : '評分模型',
    alerts: issues.length ? '<div class="alert">' + issues.map(esc).join('、') + '</div>' : '',
    metrics: Object.keys(metrics).length ? '<dl class="metrics">' + Object.entries(metrics)
      .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('') + '</dl>' : '',
    heading: single ? '' : `<div class="list-title"><h2>逐題結果</h2>${filter}</div>`,
    cases: sections.join('\n'), note,
    info: Object.entries(info).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')
  }
  const html = readFileSync(join(root, 'report.html'), 'utf8').replace(/\$(\w+)/g, (_, key) => fields[key])
  return { 'report.html': html.replace(/^[ \t]+$/gm, ''), 'summary.md': lines.join('\n') }
}

export function report(input: Result, review?: Review, out?: string, base = join(root, 'results')) {
  const { data, summary } = evaluate(input, review)
  const created = new Date().toISOString()
  const dir = out ?? join(base, created.replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8))
  const key = review && summary.exit !== 2 ? comparisonKey(data, review) : null
  const previous = previousRun(base, key)
  const meta: Metadata = {
    created, summary, comparisonKey: key, previous: previous?.created ?? null,
    tool: data.suite.tool ?? (data.claudeVersion ? 'Claude Code' : undefined),
    toolVersion: data.suite.toolVersion ?? data.claudeVersion,
    agent: data.suite.agentModel, judge: data.suite.judgeModel, commit: review?.commit, dirty: review?.dirty,
    skills: review && fingerprint(join(root, '..', 'skills'))
  }
  const files = {
    ...render(data, meta, previous),
    'results.json': JSON.stringify(data, null, 2), 'metadata.json': JSON.stringify(meta, null, 2)
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (Object.keys(files).some(name => existsSync(join(dir, name)))) throw Error('報告已存在，請使用新目錄')
  for (const [name, content] of Object.entries(files))
    writeFileSync(join(dir, name), content, { flag: 'wx', mode: 0o600 })
  return { dir, summary }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      questions: { type: 'boolean' }, review: { type: 'string' }, out: { type: 'string' }
    } })
    if (positionals.length !== 1 || (values.questions && (values.review || values.out)))
      throw Error('node evals/report.ts INPUT.json [--questions | --review REVIEW.json --out RUN]')
    const file = read(positionals[0])
    const session = file.format === 'estack-trials-v1' ? file : undefined
    if (session && values.review) throw Error('實測紀錄已包含評審結果')
    const input = session ? fromSession(session, dirname(positionals[0])) : file
    if (values.questions) {
      for (const item of questions(input)) console.log(JSON.stringify(item))
    } else {
      const { dir, summary } = report(input, values.review ? read(values.review) : session, values.out)
      console.log(dir)
      process.exitCode = summary.exit
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 2
  }
}
