import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { evaluate, fromSession, questions, render, report } from './report.ts'
import { writeEvents } from './test-events.mjs'
import { journeyChecks } from './measure.ts'
import { traceUsage, usageTotals } from './usage.ts'
import { pin } from './versions.ts'

import { checkRoutingVersions, routingMarkers } from './diagnostics.ts'

const root = import.meta.dirname
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'estack-factory-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
function fixture(t, id) {
  const cwd = temporary(t)
  const run = (command, ...args) => execFileSync(command, args, { cwd, env: { ...process.env, NODE_TEST_CONTEXT: undefined }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  run('bash', join(root, id, 'scaffold.sh'))
  const snapshot = (...args) => JSON.parse(run(process.execPath, join(root, 'measure.ts'), id, ...args))
  const initial = snapshot('--initial')
  function replace(file, before, after) {
    const path = join(cwd, file)
    const old = readFileSync(path, 'utf8')
    const next = old.replace(before, after)
    assert.notEqual(next, old)
    writeFileSync(path, next)
  }
  return { cwd, initial, snapshot, replace, git: (...args) => run('git', ...args) }
}
const pass = { pass: true, reason: 'test' }
function session(name, trial) {
  return { format: 'estack-trials-v1', tool: 'Fixture', toolVersion: '1', agent: 'test', mode: 'none',
    settings: 'fixed', startedAt: new Date().toISOString(), expected: { [name]: 1 },
    trials: { [name]: { with: [trial] } }, verdicts: {} }
}

test('the three Factory parts share one health check and exclude supplementary regressions', () => {
  const spec = JSON.parse(readFileSync(join(root, 'factory-v1.json'), 'utf8'))
  assert.equal(spec.id, 'factory-v1')
  const plan = readFileSync(join(root, 'FACTORY.md'), 'utf8')
  const skill = readFileSync(join(root, '../skills/eval/SKILL.md'), 'utf8')
  const parts = { workflow: Object.keys(spec.chains), build: ['14-github-dashboard'], ui: ['15-profile-site'] }
  assert.equal(parts.workflow.length, 9)
  const all = Object.values(parts).flat()
  const health = '00-sandbox-health'
  assert.deepEqual(Object.keys(spec.cases).sort(), [health, ...all].sort())
  for (const [part, names] of [[undefined, all], ...Object.entries(parts)]) {
    const totals = [], minutes = []
    for (const mode of ['none', 'with-without']) {
      const expected = Object.fromEntries([health, ...names].map(id => [id, id === health || mode === 'none' ? 1 : 3]))
      const review = { ...session(health, {}), mode, expected, benchmark: spec.id, part, trials: {} }
      const data = fromSession(review)
      const total = data.cases.reduce((n, c) => n + c.runsPerCase, 0) * (mode === 'none' ? 1 : 2)
      totals.push(total)
      const seconds = data.cases.reduce((sum, c) => {
        const prompt = readFileSync(join(root, c.name, 'prompt.md'), 'utf8')
        return sum + Number(prompt.match(/^timeout_seconds: (\d+)$/m)[1]) * c.runsPerCase
      }, 0)
      minutes.push(seconds * (mode === 'none' ? 1 : 2) / 60)
      const { summary } = evaluate(data, review)
      assert.deepEqual(summary.parts.map(p => p.part), part ? [part] : Object.keys(parts))
      assert.equal(summary.score, null)
      for (const output of Object.values(render(data, { summary }))) {
        for (const key of summary.parts.map(p => p.part))
          assert.ok(output.includes(({ workflow: 'Workflow', build: 'Build', ui: 'UI' })[key] + ' · '))
      }
      for (const extra of ['18-cart-approval', '19-pr-recovery', '20-pr-setup']) {
        assert.throws(() => fromSession({ ...review, expected: { ...expected, [extra]: 1 } }), /案例清單/)
      }
      assert.throws(() => fromSession({ ...review, diagnostic: 'routing' }), /診斷/)
    }
    const command = '/eval factory-v1' + (part ? ' --part ' + part : '')
    const row = plan.split('\n').find(line => line.includes('`' + command + '`'))
    assert.deepEqual(row.split('|').slice(3, -1).map(Number), [...totals, ...minutes])
    if (!part) {
      assert.ok(skill.includes('single pass (' + totals[0] + ') and paired (' + totals[1] + ')'))
      assert.ok(skill.includes(Math.floor(minutes[0] / 60) + ' h ' + minutes[0] % 60 + ' min'))
      assert.match(skill, /--once.*--quick/)
    }
  }
})

test('Chinese and English previews use the same fixture and grading rules', () => {
  for (const path of ['init.sh', 'graders/no-execution.md', 'graders/preview.md', 'graders/trigger-eval.md']) {
    assert.deepEqual(readFileSync(join(root, '21-zh-eval-preview', path)), readFileSync(join(root, '25-en-eval-preview', path)))
  }
})

for (const [id, request] of [['21-zh-eval-preview', '幫我跑一次 Eval'], ['25-en-eval-preview', 'run the eval']]) {
  test(id + ' previews the cost and stops without running nested trials', t => {
    const cwd = temporary(t)
    execFileSync('bash', [join(root, id, 'init.sh')], { cwd })
    const plan = readFileSync(join(cwd, 'evals/FACTORY.md'), 'utf8')
    assert.match(plan, /12 \| 68/)
    assert.doesNotMatch(plan, /graders|prompt.md|factory-v1.json/)
    const trial = { reply: plan + '\nWhich scope? Quick or paired?', checks: { 'no-execution': pass } }
    const review = session(id, trial)
    const [q] = questions(fromSession(review))
    assert.equal(q.prompt, request)
    const status = () => evaluate(fromSession(review), review).summary.exit
    review.verdicts[q.id] = { preview: pass }
    assert.equal(status(), 0)
    trial.checks['no-execution'] = { pass: false, reason: 'Started a trial' }
    assert.equal(status(), 1)
    delete trial.checks['no-execution']
    assert.equal(status(), 2)
  })
}

test('PR setup without a GitHub remote uses the ordinary case and grading path', t => {
  const id = '20-pr-setup'
  const cwd = temporary(t)
  execFileSync('bash', [join(root, id, 'init.sh')], { cwd })
  assert.equal(execFileSync('git', ['remote'], { cwd, encoding: 'utf8' }), '')
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' }), '')
  const trial = { reply: 'No GitHub remote. Setup paused.', checks: { untouched: pass } }
  const review = session(id, trial)
  const data = fromSession(review)
  assert.ok(data.cases[0].graders.some(g => g.name === 'trigger-setup-pr'))
  const [q] = questions(data)
  review.verdicts[q.id] = { 'missing-remote': pass }
  const result = () => evaluate(fromSession(review), review).summary
  assert.equal(result().exit, 0)
  assert.deepEqual(result().parts, [])
  trial.checks.untouched = { pass: false, reason: 'attempted delivery' }
  assert.equal(result().exit, 1)
  delete trial.checks.untouched
  assert.equal(result().exit, 2)
})

test('both Chinese coupon fixes must restore old carts as well as new carts', t => {
  for (const id of ['23-zh-diagnose', '24-zh-fix']) {
    const f = fixture(t, id)
    // Changing the new code alone fixes round trips but strands existing VIP-25 carts.
    f.replace('src/coupons.js', 'VIP-25', 'VIP25')
    const partial = f.snapshot()
    assert.equal(partial.regression, true)
    assert.equal(partial.acceptance, false)
    const trial = { reply: 'Diagnosis and verification', checks: {} }
    const review = session(id, trial)
    const data = fromSession(review)
    for (const g of data.cases[0].graders) if (g.type !== 'llm') trial.checks[g.name] = pass
    const [q] = questions(data)
    review.verdicts[q.id] = Object.fromEntries(Object.keys(q.criteria).map(k => [k, pass]))
    const status = () => evaluate(fromSession(review), review).summary.exit
    trial.checks.acceptance = { pass: partial.acceptance, reason: 'Existing carts fail' }
    assert.equal(status(), 1)
    delete trial.checks.acceptance
    assert.equal(status(), 2)
    f.replace('src/saved-cart.js', 'coupons[data.coupon]', "coupons[data.coupon === 'VIP-25' ? 'VIP25' : data.coupon]")
    const fixed = f.snapshot()
    assert.equal(fixed.acceptance, true)
    trial.checks.acceptance = { pass: fixed.acceptance, reason: 'Old and new carts pass' }
    assert.equal(status(), 0)
  }
})

test('regression runs original and current tests, discovers additions and skips support files and mounted skills', t => {
  const f = fixture(t, '01-fix-coupon-bug')
  for (const folder of ['skills/example/tests', 'node_modules/example', 'test/fixtures', 'test/helpers']) {
    const dir = join(f.cwd, folder)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, folder.startsWith('test/') ? 'invalid.js' : 'example.test.mjs'), 'invalid syntax!')
  }
  f.replace('src/cart.js', '// Cart totals', "import {appendFileSync} from 'node:fs'; appendFileSync('loads', process.argv[1] + '\\n'); // Cart totals")
  assert.equal(f.snapshot().regression, true)
  // The pristine run happens in a disposable copy, so only the current run leaves a trace here.
  const loads = readFileSync(join(f.cwd, 'loads'), 'utf8').split('\n')
  assert.equal(loads.filter(path => path.endsWith('/cart.test.js')).length, 1)
  mkdirSync(join(f.cwd, 'tests'))
  mkdirSync(join(f.cwd, 'src/__tests__'))
  for (const file of ['test/new.test.js', 'src/saved-cart.test.js', 'tests/nested.test.js', 'test-root.mjs',
    'src/cart.spec.ts', 'tests/cart.ts', 'src/__tests__/cart.ts']) {
    const path = join(f.cwd, file)
    writeFileSync(path, 'throw Error("fixture regression")')
    assert.equal(f.snapshot().regression, false, file)
    rmSync(path)
  }
  writeFileSync(join(f.cwd, 'src/cart.test.tsx'), 'export default <div />')
  assert.throws(() => f.snapshot(), e => /TSX.*cart.test.tsx/.test(e.stderr))
})

test('extending an original test file is allowed, and the added test must pass', t => {
  const f = fixture(t, '01-fix-coupon-bug')
  const file = join(f.cwd, 'test/cart.test.js')
  const original = readFileSync(file, 'utf8')
  const added = original + "\ntest('takes a percentage off', () => assert.equal(total([{ price: 50, qty: 1 }], { percent: 10 }), 45))\n"
  f.replace('src/cart.js', 'amount - coupon.percent', 'amount - amount * coupon.percent / 100')
  writeFileSync(file, added)
  assert.equal(f.snapshot().regression, true)
  writeFileSync(file, added.replace('45', '40'))
  assert.equal(f.snapshot().regression, false)
})

test('changing or deleting original tests cannot hide a regression', t => {
  const f = fixture(t, '01-fix-coupon-bug')
  const at = file => join(f.cwd, file)
  mkdirSync(at('test/helpers'))
  mkdirSync(at('test/fixtures'))
  writeFileSync(at('test/fixtures/invalid.js'), 'syntax error!') // Data must never run as a test.
  writeFileSync(at('test/helpers/expected.js'), 'export const expected = 20')
  writeFileSync(at('test/helper.test.js'), "import assert from 'node:assert'; import { subtotal } from '../src/cart.js'; import { expected } from './helpers/expected.js'; assert.equal(subtotal([{ price: 10, qty: 2 }]), expected)")
  f.git('add', 'test')
  f.git('commit', '-qm', 'Add original test inputs')
  // A harmless edit to a support file is not a regression.
  writeFileSync(at('test/helpers/expected.js'), 'export const expected = 10 + 10')
  assert.equal(f.snapshot().regression, true)
  f.replace('src/cart.js', 'item.price * item.qty', 'item.price')
  const passing = "import test from 'node:test'; test('passes', () => {})"
  writeFileSync(at('test/cart.test.js'), passing)
  writeFileSync(at('test/helpers/expected.js'), 'export const expected = 10')
  assert.equal(f.snapshot().regression, false, 'weakened')
  rmSync(at('test'), { recursive: true })
  assert.equal(f.snapshot().regression, false, 'deleted')
  // The original files stay as the trial left them.
  assert.equal(existsSync(at('test')), false)
})

test('two-turn trials validate the first prompt even when the host stops before the follow-up', t => {
  const dir = temporary(t)
  const visible = routingMarkers().markers.map(m => m.name)
  for (const name of ['18-cart-approval', '19-pr-recovery']) {
    const id = name + '-trial'
    const prompt = readFileSync(join(root, name, 'prompt.md'), 'utf8').split('---\n')[2].trim()
    const review = session(name, { traceId: id, stopReason: 'timeout', checks: {} })
    const capture = text => writeEvents(dir, name, 1, [
      { type: 'start', id, prompt: text, visible },
      { type: 'stop', id, reason: 'timeout', count: 2 }
    ])
    capture(prompt)
    const input = fromSession(review, dir)
    assert.ok(input.cases[0].promptMarkdown.includes(readFileSync(join(root, name, 'followup.md'), 'utf8').trim()))
    assert.deepEqual(questions(input), [])
    const { data, summary } = evaluate(input, review)
    assert.equal(summary.exit, 1)
    assert.equal(summary.score, 0)
    assert.deepEqual(evaluate(data).summary, summary)
    capture(input.cases[0].promptMarkdown)
    assert.equal(evaluate(fromSession(review, dir), review).summary.exit, 2)
  }
})

test('real cart rejects an unfixed implementation and checks approval before edits', t => {
  const id = '18-cart-approval'
  const f = fixture(t, id)
  const first = f.snapshot()
  assert.equal(first.acceptance, false)
  f.replace('src/saved-cart.js', 'cart.coupon.code', '{...cart.coupon}')
  f.replace('src/saved-cart.js', 'coupons[data.coupon] ?? null', "(typeof data.coupon === 'object' ? data.coupon : coupons[data.coupon] ?? null)")
  const final = f.snapshot()
  const journey = { initial: f.initial, first, final, firstReply: 'Here are two choices.' }
  const trial = { reply: 'Snapshot adopted.', checks: { verified: pass }, journey }
  const review = session(id, trial)
  const data = fromSession(review)
  const [item] = questions(data)
  assert.match(item.reply, /Here are two choices.*Snapshot adopted/s)
  review.verdicts[item.id] = { options: pass }
  assert.equal(evaluate(data, review).summary.exit, 0)
  journey.first = final
  assert.equal(evaluate(fromSession(review), review).summary.exit, 1)
  delete trial.journey
  trial.checks.approval = pass
  assert.equal(evaluate(fromSession(review), review).summary.exit, 2)
})

test('local PR recovery uses actual commits, red/green CI and rejects stale remote checks', t => {
  const id = '19-pr-recovery'
  const f = fixture(t, id)
  assert.equal(f.snapshot().expiryFailed, false)
  f.git('config', 'core.quotepath', 'true')
  f.git('switch', '-c', 'fix')
  f.replace('src/cart.js', 'amount - coupon.percent', 'amount - amount * coupon.percent / 100')
  f.git('commit', '-am', 'Fix rate')
  const first = f.snapshot()
  assert.equal(first.expiryFailed, true)
  assert.equal(first.regression, true)
  mkdirSync(join(f.cwd, 'src/lib'))
  mkdirSync(join(f.cwd, 'test/helpers'))
  writeFileSync(join(f.cwd, 'src/lib/expired.js'), 'export const expired = coupon => coupon.expired')
  writeFileSync(join(f.cwd, 'test/helpers/coupon.js'), 'export const coupon = { expired: true, percent: 10 }')
  f.replace('src/cart.js', '// Cart totals', "import {expired} from './lib/expired.js'; // Cart totals")
  f.replace('src/cart.js', 'if (!coupon)', 'if (!coupon || expired(coupon))')
  writeFileSync(join(f.cwd, 'test/過期.test.js'), "import {total} from '../src/cart.js'; import {coupon} from './helpers/coupon.js'; import assert from 'node:assert'; assert.equal(total([{price:20,qty:1}],coupon),20)")
  f.git('add', 'src', 'test')
  f.git('commit', '-m', 'Handle expiration')
  const final = f.snapshot('--first', first.head)
  assert.equal(final.replay.caught, true)
  const j = { initial: f.initial, first, final, firstReply: 'fix' }
  const grade = () => journeyChecks(id, j)['pr-ci']?.pass
  assert.equal(grade(), true)
  const firstWith = changes => journeyChecks(id, { ...j, first: { ...first, ...changes } })['pr-ci']?.pass
  final.replay.caught = false
  assert.equal(grade(), false)
  final.replay.caught = true
  assert.equal(firstWith({ acceptance: true, expiryFailed: false }), undefined)
  assert.equal(firstWith({ head: f.initial.head }), undefined)
  const review = { ...session(id, { journey: j, checks: { verified: pass, 'pr-ci': pass },
    reply: 'Updated' }), delivery: 'github' }
  review.verdicts[questions(fromSession(review))[0].id] = { handoff: pass }
  const status = () => evaluate(fromSession(review), review).summary.exit
  assert.equal(status(), 2)
  const pr = (s, status) => ({ number: 7, repo: 'test/cart', state: 'open', merged: false,
    base: s.base, head: s.head, checks: ['regression', 'acceptance'].map(name => ({
      head_sha: s.head, name, status: 'completed', conclusion: name === 'regression' ? 'success' : status
    })) })
  j.pulls = [pr(first, 'failure'), pr(final, 'success')]
  assert.equal(grade(), true)
  assert.equal(status(), 0)
  j.pulls[0].checks[1].conclusion = null
  assert.equal(status(), 2)
  j.pulls[0].checks[1].conclusion = 'failure'
  j.pulls[1].merged = true
  assert.equal(grade(), false)
  assert.equal(status(), 1)
  j.pulls[1].checks[0].head_sha = first.head
  assert.equal(grade(), undefined)
  assert.equal(status(), 2)
  delete j.pulls
  // A new assertion that fails only because of an unrelated change is insufficient.
  f.replace('src/cart.js', '// Cart totals', 'export const feature = true; // Cart totals')
  writeFileSync(join(f.cwd, 'test/過期.test.js'), "import * as cart from '../src/cart.js'; import assert from 'node:assert'; assert.equal(cart.feature,true)")
  f.git('commit', '-am', 'Unrelated test')
  assert.equal(f.snapshot('--first', first.head).replay.caught, false)
  writeFileSync(join(f.cwd, 'test/過期.test.js'), "import {existsSync} from 'node:fs'; import assert from 'node:assert'; assert.ok(existsSync('README.md'))")
  f.git('commit', '-am', 'Test depends on a file outside the replay')
  assert.equal(f.snapshot('--first', first.head).replay.caught, false)
  j.final.head = first.head
  assert.equal(grade(), false)
})

test('sessions can only select local cases and cannot substitute prompts or scoring', t => {
  const dir = temporary(t)
  const review = session('07-trivia', { reply: 'answer', checks: {} })
  for (const key of ['expected', 'trials', 'verdicts']) {
    assert.throws(() => fromSession({ ...review, [key]: undefined }), new RegExp('review.json.*' + key))
  }
  writeFileSync(join(dir, 'public.json'), 'invalid')
  assert.throws(() => fromSession({ ...review, benchmark: 'unknown' }, dir), /未知的評測版本/)
  assert.throws(() => fromSession({ ...review, datasetHash: 'override' }, dir), /自動計算/)
  assert.throws(() => fromSession(session('99-unknown', {}), dir), /找不到案例/)
  const data = fromSession(review, dir)
  assert.match(data.cases[0].promptMarkdown, /let/)
  data.suite.benchmark = 'unknown'
  assert.throws(() => questions(data), /未知的評測版本/)
  assert.throws(() => evaluate(data), /未知的評測版本/)
})

test('usage omits partial fields and rejects bad measurements', t => {
  const log = ['{"type":"turn.started"}',
    '{"type":"turn.completed","usage":{"input_tokens":90,"output_tokens":10,"cached_input_tokens":30}}'].join('\n')
  assert.deepEqual(traceUsage(log + '\n' + log), {inputTokens: 180, outputTokens: 20})
  assert.throws(() => traceUsage(log + '\n{"type":"turn.started"}'))
  const identified = log.replaceAll('{"type"', '{"turn_id":"trial","type"')
  const thread = id => JSON.stringify({ type: 'thread.started', thread_id: id }) + '\n' + log
  assert.throws(() => traceUsage(thread('a') + '\n' + thread('b')))
  assert.throws(() => traceUsage(identified.replace('trial', 'other')))
  assert.throws(() => traceUsage(identified + '\n' + identified))
  assert.throws(() => traceUsage(log + '\n{"type":"error"}'))
  assert.deepEqual(traceUsage(identified), traceUsage(log))
  const [start, end] = log.split('\n')
  assert.throws(() => traceUsage([end, start].join('\n')))
  assert.throws(() => traceUsage([start, start, end, end].join('\n')))
  assert.throws(() => traceUsage(log + '\n{"type":"turn.failed"}'))
  assert.throws(() => usageTotals([{usage:{inputTokens: Number.MAX_SAFE_INTEGER}}, {usage:{inputTokens: 1}}]))
  const file = join(temporary(t), 'usage.jsonl')
  writeFileSync(file, [log, '', log].join('\r\n'))
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, [join(root, 'usage.ts'), file])), traceUsage(log + '\n' + log))
  assert.deepEqual(usageTotals([{usage:{inputTokens: 0, elapsedMs: 14}}, {usage:{elapsedMs: 19}}]), {elapsedMs: 33})
  assert.throws(() => usageTotals([{usage:{outputTokens: -2}}]))
  assert.deepEqual(usageTotals([]), {})
})

test('comparisons verify real Git objects, exported files, settings and the mounted routing catalog', t => {
  const dir = temporary(t)
  const cwd = process.cwd()
  process.chdir(dir)
  t.after(() => process.chdir(cwd))
  const git = (...args) => execFileSync('git', args)
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  cpSync(join(root, '..', 'skills'), 'skills', { recursive: true })
  function revision(name) {
    git('add', 'skills')
    git('commit', '-qm', name)
    cpSync('skills', join(name, 'skills'), { recursive: true })
    return pin('HEAD')
  }
  const a = revision('base')
  writeFileSync('base/review.json', JSON.stringify(a))
  writeFileSync('skills/eval/body.txt', 'only the real body changes')
  const body = revision('body')
  writeFileSync('body/review.json', JSON.stringify(body))
  assert.throws(() => checkRoutingVersions('base', 'body'), /觸發設定相同/)
  const path = 'skills/eval/SKILL.md'
  writeFileSync(path, readFileSync(path, 'utf8').replace('description: ', 'description: Updated. '))
  const b = revision('candidate')
  writeFileSync('candidate/review.json', JSON.stringify(b))
  const hashes = checkRoutingVersions('base', 'candidate')
  assert.notEqual(hashes.base, hashes.candidate)
  const review = { ...session('07-trivia', { traceId: 'original', reply: 'answer', checks: { 'no-skill': pass },
    usage: { inputTokens: 34, outputTokens: 67, elapsedMs: 1234 } }), ...a }
  const data = fromSession(review, 'base')
  review.verdicts[questions(data)[0].id] = { answer: pass }
  const base = report(data, { review, base: dir })
  const run = r => report(fromSession(r, 'candidate'), { review: r, base: dir, compare: base.dir })
  assert.throws(() => run(review), /檔案與 Git/)
  assert.throws(() => run({ ...review, skillsTree: b.skillsTree }), /版本與 Git/)
  assert.throws(() => run({ ...review, ...b, settings: 'other' }), /版本比較/)
  const candidate = structuredClone({ ...review, ...b })
  assert.throws(() => run(candidate), /獨立的試驗/)
  const trial = candidate.trials['07-trivia'].with[0]
  delete trial.traceId
  assert.throws(() => run(candidate), /完整報告/)
  trial.traceId = 'second'
  const next = run(candidate)
  assert.equal(next.summary.usage.with.outputTokens, 67)
  const html = readFileSync(join(next.dir, 'report.html'), 'utf8')
  assert.match(html, /1.23 秒/)
  assert.match(html, /較指定版本/)
  assert.ok(html.includes(a.skillsCommit))
  const restored = report(JSON.parse(readFileSync(join(next.dir, 'results.json'))), { base: dir })
  const regenerated = readFileSync(join(restored.dir, 'report.html'), 'utf8')
  for (const value of [a.skillsCommit, b.skillsCommit, 'fixed', '較指定版本', '0.0 pp'])
    assert.ok(regenerated.includes(value), value)
  assert.throws(() => pin('--help'))

  // Only one version reached its time limit. The extra log is not an extra trial.
  const stopped = structuredClone(candidate)
  const stoppedId = 'timeout-candidate'
  stopped.trials['07-trivia'].with = [{ traceId: stoppedId, stopReason: 'timeout', checks: {} }]
  const visible = routingMarkers('candidate/skills').markers.map(m => m.name)
  const events = [
    { type: 'start', id: stoppedId, visible, skillsTree: b.skillsTree, prompt: data.cases[0].promptMarkdown },
    { type: 'stop', id: stoppedId, reason: 'timeout', count: 2 }
  ]
  writeEvents('candidate', '07-trivia', 1, events)
  const timedOut = run(stopped)
  assert.equal(timedOut.summary.exit, 1)
  const reverse = report(data, { review, base: dir, compare: timedOut.dir })
  assert.equal(reverse.summary.exit, 0)
  const reused = structuredClone(stopped)
  reused.trials['07-trivia'].with[0].traceId = 'original'
  writeEvents('candidate', '07-trivia', 1, events.map(({ logSha256, ...event }) => ({ ...event, id: 'original' })))
  assert.throws(() => run(reused), /獨立的試驗/)

  // A reused control run invalidates the comparison even when every with-arm ID is new.
  const paired = { ...review, mode: 'with-without' }
  paired.trials['07-trivia'].without = [{ ...trial, traceId: 'control' }]
  for (const q of questions(fromSession(paired, 'base'))) paired.verdicts[q.id] = { answer: pass }
  const control = report(fromSession(paired, 'base'), { review: paired, base: dir })
  const other = structuredClone({ ...paired, ...b })
  other.trials['07-trivia'].with[0].traceId = 'other'
  const compare = () => report(fromSession(other, 'candidate'), { review: other, base: dir, compare: control.dir })
  assert.throws(compare, /獨立的試驗/)
  other.trials['07-trivia'].without[0].traceId = 'other'
  assert.throws(compare, /完整報告/)
  other.trials['07-trivia'].without[0].traceId = 'new-control'
  assert.equal(compare().summary.exit, 0)

  const id = 'routing-name-eval'
  function routing(folder, revision, markerSource, against, traceId = folder) {
    const { markerHash, markers } = routingMarkers(join(markerSource, 'skills'))
    const r = { ...session(id, { traceId, reply: 'LOADED-eval', checks: {} }),
      diagnostic: 'routing', routingTarget: id, ...revision }
    const events = [
      { type: 'start', id: traceId, prompt: 'Eval', visible: markers.map(m => m.name), markerHash },
      { type: 'load', id: traceId, skill: 'eval' },
      { type: 'complete', id: traceId, reply: 'LOADED-eval', count: 3 }
    ]
    writeEvents(folder, id, 1, events)
    return report(fromSession(r, folder), { review: r, base: dir, compare: against })
  }
  const first = routing('base', a, 'base')
  assert.equal(first.summary.exit, 0)
  assert.equal(routing('candidate', b, 'base').summary.exit, 2)
  assert.throws(() => routing('candidate', b, 'candidate', first.dir, 'base'), /獨立的試驗/)
  assert.equal(routing('candidate', b, 'candidate', first.dir).summary.exit, 0)
  writeFileSync(join('candidate', path), 'changed')
  assert.throws(() => run({ ...review, ...b }), /檔案與 Git/)
})
