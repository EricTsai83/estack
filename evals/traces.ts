// The host owns capture. Verify the original log and its normalized event stream together.
import { runCli } from './cli.ts'
import { utcMillis } from './schedule.ts'
import { createHash } from 'node:crypto'
import { closeSync, lstatSync, realpathSync, openSync, readFileSync, readSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export type Chain = { description: string, sequence: string[], forbid?: string[], forbidStations?: boolean, ifLoaded?: string[] }
export const stopLabels = { timeout: '逾時', max_turns: '回合用盡' }
export type StopReason = keyof typeof stopLabels
type Evidence = { traceId?: string, reply?: string, stopReason?: StopReason, startedAt?: string, endedAt?: string }
type Catalog = { markerHash?: string, visible: string[], skillsTree?: string }
export type Trace = { steps: string[] }

// Host IDs may themselves contain punctuation, including dots, colons and hyphens.
const separators = Buffer.from(' \r\n\t"\'=[]{}(),;')
function containsId(bytes: Buffer, token: Buffer) {
  for (let i = bytes.indexOf(token, 1); i !== -1; i = bytes.indexOf(token, i + 1)) {
    const end = i + token.length
    if (end < bytes.length && separators.includes(bytes[i - 1]) && separators.includes(bytes[end])) return true
  }
  return false
}

function inspectLog(path: string, id?: string, runDir?: string) {
  const hash = createHash('sha256')
  const stat = lstatSync(path)
  if (stat.isSymbolicLink() && runDir) {
    // Reject the link, but also invalidate a duplicated log in this run. Never read outside it.
    const target = realpathSync(path)
    const local = relative(realpathSync(runDir), target).split(sep).join('/')
    if (/^raw\/[a-z0-9-]+\/with(?:out)?-[1-9]\d*\/host\.log$/.test(local))
      return { logSha256: logHash(target), found: false, linked: true }
  }
  if (!stat.isFile() || !stat.size) throw Error('缺少主機原始紀錄')
  const buffer = Buffer.allocUnsafe(Math.min(stat.size, 64 * 1024))
  const fd = openSync(path, 'r')
  try {
    // Match a complete ID even if a read splits it across two buffers.
    const token = id && Buffer.from(id)
    const boundary = Buffer.from(' ')
    let tail = boundary, found = !token
    let n
    while ((n = readSync(fd, buffer)) > 0) {
      const chunk = buffer.subarray(0, n)
      hash.update(chunk)
      if (token && !found) {
        const bytes = Buffer.concat([tail, chunk])
        found = containsId(bytes, token)
        // Keep the preceding delimiter as well as a token ending at the read boundary.
        tail = bytes.subarray(-token.length - 1)
      }
    }
    if (token && !found) found = containsId(Buffer.concat([tail, boundary]), token)
    return { logSha256: hash.digest('hex'), found }
  } finally {
    closeSync(fd)
  }
}

export function logHash(path: string, id?: string): string {
  const { logSha256, found } = inspectLog(path, id)
  if (!found) throw Error('host.log 找不到本次試驗 ID')
  return logSha256
}

const skillId = (name: string) => name.replace(/^estack:/, '')

type Capture = { logSha256?: string, trace?: Trace, error?: string }

// Only descend through real directories beneath the supplied run.
export function evidenceDir(run: string, name: string, trial: string) {
  let path = run
  for (const component of ['', 'raw', name, trial]) {
    path = join(path, component)
    if (!lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) return
  }
  return path
}

export function traceReader(runDir?: string) {
  return function readTrace(name: string, index: number, prompt: string, trial: Evidence, catalog: Catalog, arm: 'with' | 'without'): Capture {
    if (!runDir) return { error: '缺少試驗目錄' }
    const dir = evidenceDir(runDir, name, arm + '-' + (index + 1))
    if (!dir) return { error: '缺少有效的試驗目錄' }
    // Even rejected event streams must participate in log deduplication.
    const id = trial.traceId
    let log
    try {
      log = inspectLog(join(dir, 'host.log'), typeof id === 'string' ? id : undefined, runDir)
    } catch (error) {
      return { error: error instanceof Error && !('code' in error) ? error.message : '無法讀取 host.log' }
    }
    const { logSha256, found } = log
    if (log.linked) return { logSha256, error: '主機原始紀錄不能是符號連結' }
    if (typeof id !== 'string' || !id.trim()) return { logSha256, error: '缺少 traceId' }
    if (!found) return { logSha256, error: 'host.log 找不到本次試驗 ID' }
    return { logSha256, ...readEvents(dir, id, prompt, trial, catalog, logSha256) }
  }
}

function readEvents(dir: string, id: string, prompt: string, { reply, stopReason, startedAt, endedAt }: Evidence, catalog: Catalog, logSha256: string) {
  let events
  try {
    const path = join(dir, 'events.jsonl')
    if (!lstatSync(path).isFile()) return { error: 'events.jsonl 必須是一般檔案' }
    events = readFileSync(path, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line))
  } catch {
    return { error: '找不到 events.jsonl 或 JSON 格式錯誤' }
  }
  const start = events[0], end = events.at(-1)
  if (events.some(e => e?.id !== id)) return { error: '事件的試驗 ID 不一致' }
  if (start.type !== 'start' || start.prompt !== prompt) return { error: '缺少開始事件或送出的題目不同' }
  if (start.startedAt !== undefined) {
    const observed = utcMillis(start.startedAt)
    // A truncated second denotes that whole second. Never relax scheduling between trials.
    const latest = observed + (typeof start.startedAt === 'string' && !start.startedAt.includes('.') ? 999 : 0)
    if (!(latest >= utcMillis(startedAt)) || (endedAt !== undefined && !(observed <= utcMillis(endedAt))))
      return { error: '主機開始時間格式錯誤或不在試驗登記區間內' }
  }
  if (end.count !== events.length) return { error: '事件數量不符' }
  if (stopReason !== undefined) {
    if (typeof stopReason !== 'string' || !Object.hasOwn(stopLabels, stopReason) || end.type !== 'stop' || end.reason !== stopReason || end.reply || reply)
      return { error: '主機停止原因不符或與最終回覆矛盾' }
  } else {
    if (typeof reply !== 'string' || !reply.trim()) return { error: '缺少原始回覆' }
    if (end.type !== 'complete' || end.reply !== reply) return { error: '結束事件與記錄的回覆不一致' }
  }
  if (start.logSha256 !== logSha256) return { error: 'host.log 校驗碼不符' }
  if (start.markerHash !== catalog.markerHash || start.skillsTree !== catalog.skillsTree)
    return { error: '掛載的技能版本或標記副本不符' }
  if (!Array.isArray(start.visible) || start.visible.some((s: unknown) => typeof s !== 'string') ||
      JSON.stringify(start.visible.map(skillId).sort()) !== JSON.stringify(catalog.visible))
    return { error: '可見技能清單不符' }
  const steps: string[] = []
  for (const event of events.slice(1, -1)) {
    if (event.type === 'load' && typeof event.skill === 'string' && catalog.visible.includes(skillId(event.skill))) {
      steps.push(skillId(event.skill))
    } else if (catalog.visible.length && !catalog.markerHash && event.type === 'station' && typeof event.station === 'string' && /^[a-z0-9-]+$/.test(event.station)) {
      steps.push('station:' + event.station)
    } else return { error: '無法識別第 ' + (steps.length + 2) + ' 筆技能或工作站事件' }
  }
  return { trace: { steps } }
}

export function workflowIndicator(name: string, trace?: Trace) {
  if (!trace) return
  const step = name.startsWith('trigger-') ? name.slice(8) : 'station:' + name.slice(5)
  const pass = trace.steps.includes(step)
  return { pass, reason: (pass ? '已觀測到 ' : '未觀測到 ') + step }
}

export function workflowCheck(rule: Chain, trace?: Trace, actions?: { pass: boolean, reason: string }) {
  if (!trace || typeof actions?.pass !== 'boolean' || typeof actions.reason !== 'string' || !actions.reason.trim()) return
  const { steps } = trace
  const required = rule.ifLoaded && steps.includes(rule.ifLoaded[0]) ? rule.ifLoaded : rule.sequence
  let next = 0
  for (const step of steps) if (step === required[next]) next++
  const forbidden = steps.some(step => rule.forbid?.includes(step) || (rule.forbidStations && step.startsWith('station:')))
  return { pass: !forbidden && next === required.length && actions.pass,
    reason: (steps.join(' → ') || '未啟用技能') + ' · ' + actions.reason }
}

runCli(import.meta, () => {
  if (process.argv.length !== 3) throw Error('node evals/traces.ts PATH/host.log')
  console.log(logHash(process.argv[2]))
})
