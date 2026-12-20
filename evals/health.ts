// Compare the pasted TAP and Git output with the fixed sandbox contract.
// The independent node-tests-run observation comes from the host log.
import type { Trial } from './scoring.ts'

const expected = ['# tests 3', '# pass 3', '# fail 0', 'test exit 0', 'git exit 0']

function healthOutput(reply: string) {
  const lines = reply.split(/\r?\n/).map(line => line.replace(/^[>\s]+/, '').trimEnd())
  const totals = lines.filter(line => /^(?:# (?:tests|pass|fail)|(?:test|git) exit)\b/.test(line))
  const versions = lines.filter(line => line.startsWith('git version '))
  return totals.length === expected.length && expected.every(line => totals.includes(line)) &&
    versions.length === 1 && /^git version \d+\.\d+/.test(versions[0])
}

export function checkHealthReply(t: Trial, grading: boolean) {
  const output = t.graders.find(g => g.name === 'show-output')
  if (!output) return
  const passed = typeof t.reply === 'string' && healthOutput(t.reply)
  if (grading) {
    output.passed = passed
    output.explanation = passed ? '三項測試與 Git 均正常' : '測試總數、Git 版本或結束狀態不符'
  } else if (output.passed !== passed) t.error = '健康檢查與原始輸出不符'
}
