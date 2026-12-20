// Synthetic host logs used only in offline regression tests.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

export function writeEvents(dir, name, index, events, log = JSON.stringify(events), arm = 'with') {
  const raw = join(dir, 'raw', name, arm + '-' + index)
  mkdirSync(raw, { recursive: true })
  writeFileSync(join(raw, 'host.log'), log)
  events[0].logSha256 ??= createHash('sha256').update(log).digest('hex')
  const file = join(raw, 'events.jsonl')
  writeFileSync(file, events.map(e => JSON.stringify(e)).join('\n'))
  return file
}
