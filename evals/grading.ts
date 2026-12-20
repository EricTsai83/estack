// Check each trial independently, then summarize repetitions for its case.
import { createHash } from 'node:crypto'
import { health, profile } from './case-catalog.ts'
import { stopLabels } from './traces.ts'
import { checkHealthReply } from './health.ts'
import { validScreens } from './screens.ts'
import { websiteWeights } from './website.ts'
import type { Case, Result, ReviewContext, Trial } from './scoring.ts'

export type Arm = 'with' | 'without'
export { health }
export const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const indicator = (name: string) => /^(trigger|read)-/.test(name)
export const mean = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0) / numbers.length
export const arms: Arm[] = ['with', 'without']

function question(c: Case, arm: Arm, i: number, trial: Trial) {
  if (trial.stopReason) return
  const criteria = Object.fromEntries(c.graders.filter(g => g.type === 'llm').map(g => [g.name, g.config.criteria]))
  const reply = trial.graders.find(g => Object.hasOwn(criteria, g.name) && g.evidence?.trim())?.evidence
  if (!reply || trial.error || trial.skippedPaidGraders || !Object.keys(criteria).length ||
      Object.values(criteria).some(value => !value?.trim())) return
  const prompt = c.promptMarkdown
  return { id: hash([c.name, arm, i, prompt, criteria, reply]).slice(0, 16), prompt, reply, criteria }
}

export function checkBenchmark(id: string | undefined) {
  if (id !== undefined && id !== 'factory-v1') throw Error('未知的評測版本')
  return id
}

export function questions(data: Result) {
  checkBenchmark(data.suite.benchmark)
  const items = []
  for (const c of data.cases) for (const arm of arms) {
    for (const [i, trial] of (c.arms[arm] ?? []).entries()) {
      const item = question(c, arm, i, trial)
      if (item) items.push(item)
    }
  }
  return items.sort((a, b) => a.id.localeCompare(b.id))
}

// Indicators are optional on the control arm. Every scored check must appear exactly once.
export function sameChecks(required: string[], grades: { name: string }[]) {
  const remaining = new Set(required)
  if (!remaining.size || remaining.size !== required.length) return false
  for (const g of grades) if (!indicator(g.name) && !remaining.delete(g.name)) return false
  return !remaining.size
}

function grade(c: Case, arm: Arm, i: number, t: Trial, review: ReviewContext) {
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
}

function outcomeOf(c: Case, t: Trial) {
  if (t.stopReason) return { passed: false, score: 0 }
  const scored = t.graders.filter(g => !indicator(g.name))
  const total = scored.reduce((sum, g) => sum + g.weight, 0)
  if (!Number.isFinite(total) || !total || scored.some(g => typeof g.passed !== 'boolean' || !(g.weight > 0)))
    return { passed: null, score: null }
  const passed = scored.every(g => g.passed)
  const score = c.routing ? Number(passed) : scored.reduce((sum, g) => sum + (g.passed ? g.weight : 0), 0) / total
  return { passed, score }
}

function hasScore(trial: Trial) {
  return typeof trial.passed === 'boolean' && typeof trial.score === 'number' && trial.score >= 0 && trial.score <= 1
}

// Preserve the outcome for paired comparisons when regenerating a graded report.
function applyWorkflowVerdict(trial: Trial, outcome: boolean | null | undefined) {
  const chain = trial.chain
  const missingChain = typeof chain?.pass !== 'boolean' || typeof chain.reason !== 'string' || !chain.reason.trim()
  if (missingChain || !hasScore(trial) || typeof outcome !== 'boolean') {
    delete trial.outcomePassed
    trial.passed = trial.score = null
    return missingChain ? '缺少技能串聯證據' : '缺少成果判定'
  }
  trial.outcomePassed = outcome
  trial.passed = outcome && chain.pass
  trial.score = Number(trial.passed)
}

// The same identity checks apply to both arms and to every Factory part.
export function validateTrialIdentities(data: Result) {
  const seen = new Map<string, Trial>()
  function invalidate(trial: Trial, reason: string) {
    trial.error ||= reason
    trial.passed = trial.score = null
    delete trial.outcomePassed
    delete trial.chain
    delete trial.usage
    for (const grade of trial.graders) {
      grade.passed = null
      grade.explanation = trial.error
    }
  }
  function register(key: string, trial: Trial, reason: string) {
    const first = seen.get(key)
    if (!first) return seen.set(key, trial)
    invalidate(first, reason)
    invalidate(trial, reason)
  }
  for (const c of data.cases) for (const arm of arms) for (const trial of c.arms[arm] ?? []) {
    const id = trial.traceId
    if ((trial.agent !== undefined && trial.agent !== data.suite.agentModel) ||
        (trial.tool !== undefined && trial.tool !== data.suite.tool) ||
        (trial.toolVersion !== undefined && trial.toolVersion !== data.suite.toolVersion))
      invalidate(trial, '試驗工具、版本或模型與計畫不符')
    if (trial.stopReason !== undefined && (typeof trial.stopReason !== 'string' || !Object.hasOwn(stopLabels, trial.stopReason) ||
        trial.reply || trial.chain?.pass || trial.graders.some(g => g.evidence)))
      invalidate(trial, '停止原因無效或與試驗結果矛盾')
    const logged = trial.stopReason || (data.suite.expected && arm === 'with' && (c.expectedChain || c.routing))
    if (logged && (typeof trial.logSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(trial.logSha256)))
      invalidate(trial, '缺少有效主機紀錄校驗碼')
    const required = logged || data.suite.skillsTree || trial.logSha256
    if (!required && id === undefined) continue
    if (typeof id !== 'string' || !id.trim() || id !== id.trim()) invalidate(trial, '缺少有效試驗 ID')
    else register('id:' + id, trial, '重複使用試驗 ID')
    if (trial.logSha256) register('log:' + trial.logSha256, trial, '重複使用主機紀錄')
  }
  return seen.size ? [...seen.keys()] : undefined
}

// Older Workflow reports saved only the standalone outcome. Planned runs also save the combined score.
function replayIssue(c: Case, t: Trial, workflow: boolean, suite: Result['suite']) {
  if ((!suite.benchmark && !suite.expected) || !hasScore(t)) return
  const { passed, score } = outcomeOf(c, t)
  if (!workflow) {
    if (t.passed !== passed || t.score !== score) return '評分與必要判定不符'
    return
  }
  if (t.outcomePassed !== passed) return '成果與必要判定不符'
  const combined = passed && t.chain?.pass
  if (suite.expected && (t.passed !== combined || t.score !== Number(combined))) return '成果與技能串聯的綜合判定不符'
}

// Build evidence can survive a host stop before rendering. Visual passes still need both captures.
function isValidPortfolioEvidence(t: Trial) {
  if (!validScreens(t.screens, t.unattemptedViewports)) return false
  if (!t.unattemptedViewports) return true
  if (t.stopReason) return !t.graders.some(g => g.name !== 'vite-build' && !indicator(g.name) && g.passed)
  return t.unattemptedViewports === 'both' && t.graders.some(g => g.name === 'vite-build' && g.passed === false) &&
    t.graders.every(g => indicator(g.name) || (g.passed === false && g.explanation?.trim()))
}

function caseDiagnostics(c: Case) {
  const runs = c.arms.with ?? []
  const grades = runs.flatMap(t => t.graders)
  const routes = [...new Set(grades.filter(g => indicator(g.name)).map(g => g.name))].map(name => {
    const observed = grades.filter(g => g.name === name && typeof g.passed === 'boolean')
    return name + ' ' + (observed.length === runs.length ? observed.filter(g => g.passed).length + '/' + runs.length : '未觀測')
  })
  const failed = [...new Set(grades.filter(g => !indicator(g.name) && g.passed === false).map(g => g.name))]
  if (runs.some(t => t.chain?.pass === false)) failed.push('skill-chain')
  return { routes, failed }
}

function incomplete(t: Trial) {
  if (t.error || t.skippedPaidGraders || !hasScore(t) || !t.graders.length) return true
  return !t.stopReason && t.graders.some(g =>
    (!indicator(g.name) && typeof g.passed !== 'boolean') || g.explanation?.startsWith('not graded:'))
}

export function summarizeCase(c: Case, suite: Result['suite'], issues: Set<string>, review?: ReviewContext) {
  const paired = suite.ablation === 'with-without'
  if (review) delete c.aggregates
  // --runs overrides the prompt default without always changing runsPerCase.
  if (review) c.expectedRuns = review.expected[c.name]
  const count = review ? review.expected[c.name] : c.expectedRuns ?? c.runsPerCase
  if (!Number.isInteger(count) || count < 1 || (!paired && c.arms.without?.length))
    issues.add(c.name + ' 測試設定不符')
  const checkOutput = c.name === health && c.graders.some(g => g.name === 'show-output' && g.type === 'observation')
  const required = c.graders.map(g => g.name).filter(name => !indicator(name))
  const weights = websiteWeights(c.name)
  const weighted = weights.size && (suite.revision === 2 || required.includes('load-time'))
  function summarize(arm: Arm) {
    const trials = c.arms[arm] ?? []
    const workflow = arm === 'with' && !!c.expectedChain
    trials.forEach((t, i) => {
      if (c.name === profile && !isValidPortfolioEvidence(t)) {
        delete t.screens
        t.error ||= '缺少有效的桌機或手機截圖'
      }
      if (checkOutput && !t.error && !t.stopReason) checkHealthReply(t, Boolean(review))
      if (!sameChecks(required, t.graders)) t.error ||= '必要評分項目不符或重複'
      if (weighted && (!sameChecks([...weights.keys()], t.graders) ||
          t.graders.some(g => !indicator(g.name) && g.weight !== weights.get(g.name))))
        t.error ||= '網站評分項目或權重不符'
      if (!review && !t.error) {
        const issue = replayIssue(c, t, workflow, suite)
        if (issue) t.error = issue
      }
      if (t.error) {
        t.passed = t.score = null
        issues.add(c.name + ' ' + arm + '-' + (i + 1) + ' ' + t.error)
        return
      }
      if (review) {
        if (!t.stopReason) grade(c, arm, i, t, review)
        Object.assign(t, outcomeOf(c, t))
      }
      if (workflow) {
        const issue = applyWorkflowVerdict(t, review ? t.passed : t.outcomePassed)
        if (issue) issues.add(c.name + ' ' + issue)
      }
    })
    if (!trials.length || trials.length !== count || trials.some(incomplete)) {
      issues.add(c.name + ' (' + arm + ') 資料不完整')
      return null
    }
    const pass = trials.filter(t => t.passed).length
    if (c.name === health && pass < count) issues.add((arm === 'with' ? '有' : '無') + ' estack 組環境檢查失敗')
    const score = suite.benchmark === 'factory-v1' ? pass / count : mean(trials.map(t => t.score!))
    const outcomeScore = workflow ? trials.filter(t => t.outcomePassed).length / count : undefined
    const websitePoints = weighted ? mean(trials.map(t => t.score! * 100)) : undefined
    return { score, pass, count, outcomeScore, websitePoints }
  }
  const withPlugin = summarize('with')
  const without = paired ? summarize('without') : null
  const { routes, failed } = caseDiagnostics(c)
  const requireControlPass = paired && c.name === health
  const ok = withPlugin && (!paired || without) && withPlugin.pass === count && (!requireControlPass || without?.pass === count)
  return { name: c.name, part: c.part, with: withPlugin, without, routes, failed, ok }
}
