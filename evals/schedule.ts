// One ordering rule for the agent's next step and the final timing audit.
import { health } from './case-catalog.ts'
import type { Arm } from './grading.ts'

export type TrialRecord = {
  startedAt?: string, endedAt?: string, agent?: string, tool?: string, toolVersion?: string
}
type Slot = { name: string, arm: Arm, run: number, action: 'start' | 'recover' }
type Trials = Record<string, Partial<Record<Arm, TrialRecord[]>>>
const forward: Arm[] = ['with', 'without'], reverse: Arm[] = ['without', 'with']

export function utcMillis(value?: string) {
  if (typeof value !== 'string') return NaN
  const ms = Date.parse(value)
  const canonical = value.replace(/(T\d\d:\d\d:\d\d)Z$/, '$1.000Z')
  return Number.isFinite(ms) && new Date(ms).toISOString() === canonical ? ms : NaN
}

export function factoryProgress(expected: Record<string, number>, trials: Trials, paired: boolean) {
  let next: Slot | null = null
  let ready = -Infinity
  let task = 0
  for (const name of Object.keys(expected).sort()) {
    const runs = expected[name]
    const recorded = trials[name] === undefined ? {} : trials[name]
    if (!recorded || typeof recorded !== 'object' || Array.isArray(recorded) ||
        Object.entries(recorded).some(([arm, entries]) => !['with', 'without'].includes(arm) || !Array.isArray(entries)))
      return { issue: name + ' 試驗紀錄格式錯誤' }
    if ((recorded.with?.length ?? 0) > runs || (recorded.without?.length ?? 0) > (paired ? runs : 0))
      return { issue: name + ' 超過預定執行次數' }
    let end = ready
    let gap = false
    for (let i = 0; i < runs; i++) {
      const order: Arm[] = !paired ? ['with'] : (task + i) % 2 ? reverse : forward
      for (const arm of order) {
        const trial = recorded[arm]?.[i]
        if (trial === undefined) {
          next ??= { name, arm, run: i + 1, action: 'start' }
          gap = true
          continue
        }
        const start = utcMillis(trial?.startedAt)
        if (gap || !(start >= end)) return { issue: name + ' 配對順序、開始時間或試驗重疊異常' }
        if (trial.endedAt === undefined) {
          next = { name, arm, run: i + 1, action: 'recover' }
          gap = true
          continue
        }
        end = utcMillis(trial.endedAt)
        if (!(end > start)) return { issue: name + ' 結束時間無效' }
      }
    }
    if (name === health) ready = gap ? Infinity : end
    else task++
  }
  return { next }
}
