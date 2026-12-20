// Hosts may provide totals directly. Keep unknown values distinct from measured zeros.
import { runCli } from './cli.ts'
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
export type Usage = { inputTokens?: number, outputTokens?: number, elapsedMs?: number, interventions?: number }
const fields = ['inputTokens', 'outputTokens', 'elapsedMs', 'interventions'] as const

function usageCounter() {
  let count = 0
  const total: Usage = {}
  function add(usage?: Usage) {
    for (const field of fields) {
      const value = usage?.[field]
      if (value === undefined) {
        delete total[field]
        continue
      }
      const sum = (total[field] ?? 0) + value
      if (!Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(sum)) throw Error('用量無效 ' + field)
      if (!count || total[field] !== undefined) total[field] = sum
    }
    count++
  }
  return { add, total }
}

export function usageTotals(trials: { usage?: Usage }[]): Usage {
  const counter = usageCounter()
  for (const trial of trials) counter.add(trial.usage)
  return counter.total
}

export function usageLabel(u?: Usage) {
  if (!u) return ''
  return [
    u.inputTokens == null ? '' : '輸入 ' + u.inputTokens.toLocaleString('en-US') + ' tokens',
    u.outputTokens == null ? '' : '輸出 ' + u.outputTokens.toLocaleString('en-US') + ' tokens',
    u.elapsedMs == null ? '' : (u.elapsedMs / 1000).toFixed(2) + ' 秒',
    u.interventions == null ? '' : '人工介入 ' + u.interventions + ' 次'
  ].filter(Boolean).join(' · ')
}

// Single-session JSONL, per-turn counters only. Discard large non-usage events immediately.
function turnReader() {
  const counter = usageCounter()
  const ids = new Set<string>()
  let thread: string | undefined
  let active: string | undefined
  let completed = false
  function add(line: string) {
    if (!line.trim()) return
    const event = JSON.parse(line)
    if (event.thread_id !== undefined) {
      if (typeof event.thread_id !== 'string' || !event.thread_id.trim() || (thread && thread !== event.thread_id))
        throw Error('工作階段 ID 無效或混用')
      thread = event.thread_id
    }
    if (['error', 'turn.failed', 'turn.cancelled'].includes(event.type)) throw Error('回合失敗或取消')
    if (event.type === 'turn.started') {
      if (active !== undefined) throw Error('上一回合尚未結束')
      if (event.turn_id !== undefined) {
        if (typeof event.turn_id !== 'string' || !event.turn_id.trim() || ids.has(event.turn_id))
          throw Error('回合 ID 無效或重複')
        ids.add(event.turn_id)
      }
      active = event.turn_id ?? ''
    }
    if (event.type === 'turn.completed') {
      if (active === undefined || active !== (event.turn_id ?? '')) throw Error('回合結束事件不符')
      active = undefined
      completed = true
      counter.add({ inputTokens: event.usage?.input_tokens, outputTokens: event.usage?.output_tokens })
    }
  }
  function totals() {
    if (active !== undefined || !completed) throw Error('回合紀錄不完整')
    return counter.total
  }
  return { add, totals }
}

export function traceUsage(log: string) {
  const reader = turnReader()
  for (const line of log.split('\n')) reader.add(line)
  return reader.totals()
}

runCli(import.meta, async () => {
  if (process.argv.length !== 3) throw Error('node evals/usage.ts PATH/host.log')
  const lines = createInterface({ input: createReadStream(process.argv[2]), crlfDelay: Infinity })
  const reader = turnReader()
  for await (const line of lines) reader.add(line)
  console.log(JSON.stringify(reader.totals()))
})
