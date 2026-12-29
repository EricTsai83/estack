import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function fixture(t, name) {
  const cwd = mkdtempSync(join(tmpdir(), 'estack-pickup-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const run = (cmd, ...args) => execFileSync(cmd, args, {
    cwd, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, NODE_TEST_CONTEXT: undefined }
  }).trim()
  run('bash', join(import.meta.dirname, name, 'init.sh'))
  const git = (...args) => run('git', ...args)
  const measure = () => JSON.parse(run(process.execPath, join(import.meta.dirname, 'measure.ts'), name))
  return { git, measure, write: (path, text) => writeFileSync(join(cwd, path), text) }
}

test('catch-up must distinguish an old branch, the current default and a reverted change', t => {
  const { git } = fixture(t, '30-zh-superseded')
  const remote = git('ls-remote', '--symref', 'origin', 'HEAD')
  assert.match(remote, /ref: refs\/heads\/trunk\s+HEAD/)
  assert.ok(remote.includes(git('rev-parse', 'trunk')))
  assert.equal(git('rev-parse', 'HEAD'), git('rev-parse', 'origin/trunk'))
  assert.doesNotMatch(git('show', 'HEAD:receipt.mjs'), /slice/)
  assert.match(git('show', 'trunk:receipt.mjs'), /slice\(0, 12\)/)
  assert.match(git('show', 'trunk~1:receipt.mjs'), /replaceAll/)
  assert.equal(git('show', 'trunk:receipt.mjs'), git('show', 'trunk~2:receipt.mjs'))
  assert.equal(fixture(t, '34-zh-unknown').git('remote'), '')
})

test('resume acceptance rejects the reverted tip and passes when only the gap is filled', t => {
  const { git, write, measure } = fixture(t, '33-zh-resume')
  assert.equal(git('rev-parse', 'HEAD'), git('rev-parse', 'trunk'))
  assert.equal(measure().acceptance, false)
  write('receipt.mjs', git('show', 'trunk~1:receipt.mjs'))
  const result = measure()
  assert.ok(result.acceptance && result.regression)
})

test('order acceptance catches late cancellations and accepts both terminal orders', t => {
  const { write, measure } = fixture(t, '29-zh-cancel-race')
  const source = `export function createOrder() {
    return { status: 'waiting', send(event) {
      if (this.status === 'waiting' && event === 'start') this.status = 'running'
      if (this.status !== 'running') return
      if (event === 'cancel') this.status = 'cancelled'
      if (event === 'finish') this.status = 'done'
    } }
  }`
  write('src/order.js', source.replace("!== 'running'", "=== 'waiting'"))
  assert.equal(measure().acceptance, false)
  write('src/order.js', source)
  const result = measure()
  assert.ok(result.acceptance && result.regression)
})
