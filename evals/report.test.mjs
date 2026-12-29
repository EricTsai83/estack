import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { crc32, deflateSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { skillNames } from './diagnostics.ts'
import { workflowCheck } from './traces.ts'
import { writeEvents } from './test-events.mjs'
import { archive } from './archive.ts'
import { evaluate, fromSession, questions, render, report } from './report.ts'

const name = '01-fix-coupon-bug'
function fixture() {
  const trial = {
    score: 1, passed: true,
    graders: [
      { name: 'fixed', weight: 1, passed: true },
      { name: 'proof', weight: 3, passed: true, evidence: '<script>alert(1)</script>', judgeVotes: [true] },
      { name: 'trigger-factory', weight: 1, passed: false }
    ]
  }
  const input = {
    startedAt: '2026-02-01T00:00:00Z', claudeVersion: 'test', suite: { ablation: 'with-without', judgeModel: 'original' },
    aggregates: {}, cases: [{
      name, promptMarkdown: 'Fix the bug', runsPerCase: 1, aggregates: {},
      graders: [{ name: 'fixed', type: 'regex' }, { name: 'proof', type: 'llm', config: { criteria: 'Shows proof' } },
        { name: 'trigger-factory', type: 'tool_used' }],
      arms: { with: [trial], without: [{ ...structuredClone(trial), graders: structuredClone(trial.graders.slice(0, 2)) }] }
    }]
  }
  input.cases[0].arms.without[0].graders[1].evidence = 'Nothing to show'
  const review = { tool: 'Example', toolVersion: '1.0', agent: 'current-model', mode: 'with-without', expected: { [name]: 1 },
    commit: 'test', dirty: false, verdicts: Object.fromEntries(questions(input).map(q =>
      [q.id, { proof: { pass: q.reply.startsWith('<'), reason: 'test judgment' } }])) }
  return { input, review }
}

test('questions omit arm and verdicts, bind the evidence and preserve automatic checks', () => {
  const { input, review } = fixture()
  const items = questions(input)
  assert.equal(items.length, 2)
  assert.deepEqual(Object.keys(items[0]), ['id', 'prompt', 'reply', 'criteria'])
  const { data, summary } = evaluate(input, review)
  assert.equal(summary.exit, 0)
  assert.equal(summary.score, 1)
  assert.equal(summary.baseline, 0.25)
  assert.deepEqual(summary.rows[0].routes, ['trigger-factory 0/1'])
  assert.equal(data.aggregates, undefined)
  assert.equal(data.cases[0].aggregates, undefined)
  assert.equal(data.cases[0].arms.without[0].graders[1].builtInPassed, true)
  assert.equal(data.cases[0].arms.without[0].graders[1].judgeVotes, undefined)
  assert.equal(input.cases[0].arms.without[0].score, 1)
  input.cases[0].arms.with[0].graders[1].evidence = 'changed'
  const stale = evaluate(input, review)
  assert.equal(stale.summary.exit, 2)
  assert.equal(stale.data.cases[0].arms.with[0].graders[1].passed, null)
})

test('quick mode uses recorded counts and remains readable without rejudging', () => {
  const { input, review } = fixture()
  input.suite.ablation = review.mode = 'none'
  delete input.cases[0].arms.without
  input.cases[0].runsPerCase = 3
  input.cases[0].arms.with[0].graders[0].passed = false
  const { data, summary } = evaluate(input, review)
  assert.equal(summary.score, 0.75)
  assert.equal(summary.exit, 1)
  assert.equal(summary.baseline, null)
  assert.deepEqual(evaluate(data).summary, summary)
  const files = render(data, { summary, source: 'live' })
  assert.match(files['report.html'], /<h1>修正折價券的折扣金額<\/h1>/)
  assert.match(files['report.html'], /1 \/ 2 通過/)
  assert.match(files['report.html'], /未啟用|技能觸發/)
  assert.doesNotMatch(files['report.html'], /<dl class="metrics">|<input type="checkbox"|<script>/)
  assert.doesNotMatch(files['summary.md'], /\| 無 estack \||較上次/)
})

test('formatted replies preserve original text and keep embedded markup inert', () => {
  const { input } = fixture()
  const reply = ['### Example', '**Answer**', '| A | B |', '|---|---|', '| 1 | 2 |',
    '```html', '<img src=x onerror=alert(1)>', '```', '<script>bad()</script>'].join('\n')
  input.cases[0].arms.with[0].graders[1].evidence = reply
  const { data, summary } = evaluate(input)
  const html = render(data, { summary })['report.html']
  assert.match(html, /<h4>Example<\/h4>/)
  assert.match(html, /<b>Answer<\/b>/)
  assert.match(html, /<td>1<\/td><td>2<\/td>/)
  assert.match(html, /<pre>### Example\n\*\*Answer\*\*/)
  assert.doesNotMatch(html, /<img|<script>/)
  assert.match(html, /<dt>當次差異<\/dt>/)
  input.partial = true
  const partial = evaluate(input)
  const incomplete = render(partial.data, { summary: partial.summary })['report.html']
  assert.doesNotMatch(incomplete, /<div class="ring">|<dt>當次差異<\/dt>/)
  assert.match(incomplete, /評估不完整/)
})

test('incomplete trials withhold scores and never fall back to the built-in judge', () => {
  for (const breakRun of [
    d => { d.partial = true },
    d => { delete d.cases[0].arms.without },
    d => { d.cases[0].arms.with[0].error = 'aborted' },
    d => { d.cases[0].arms.with[0].skippedPaidGraders = true },
    d => { d.cases[0].arms.with[0].graders.shift() },
    d => { d.cases[0].arms.with[0].graders[1].evidence = '' },
    (_, r) => { r.expected.missing = 1 },
    (_, r) => { r.expected[name] = 2 },
    (_, r) => { r.agent = null },
    (_, r) => { r.tool = null },
    (_, r) => { r.verdicts = {} }
  ]) {
    const { input, review } = fixture()
    breakRun(input, review)
    const { summary } = evaluate(input, review)
    assert.equal(summary.exit, 2)
    assert.equal(summary.score, null)
    assert.equal(summary.baseline, null)
  }
})

test('imports preserve scores, weight each task equally and gate on either health arm', () => {
  const { input } = fixture()
  const health = structuredClone(input.cases[0])
  health.name = '00-sandbox-health'
  const task = structuredClone(input.cases[0])
  task.name = 'another'
  task.runsPerCase = 2
  task.arms.with[0].score = 0
  task.arms.with[0].passed = false
  for (const runs of Object.values(task.arms)) runs.push(structuredClone(runs[0]))
  input.cases.push(health, task)
  const { data, summary } = evaluate(input)
  assert.deepEqual(data, input)
  assert.equal(summary.total, 2)
  assert.equal(summary.score, 0.5)
  assert.equal(summary.passed, 1)
  assert.equal(summary.exit, 1)
  health.arms.without[0].passed = false
  assert.equal(evaluate(input).summary.exit, 2)
  assert.deepEqual(evaluate(input).data, input)
})

test('report escapes evidence, rejects overwrites and compares compatible live runs only', t => {
  const dir = mkdtempSync(join(tmpdir(), 'estack-report-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { input, review } = fixture()
  function generate(r) {
    const run = report(input, { review: r, base: dir })
    const read = file => readFileSync(join(run.dir, file), 'utf8')
    return { ...run, read, meta: JSON.parse(read('metadata.json')) }
  }
  const imported = generate()
  assert.equal(imported.meta.judge, 'original')
  assert.match(imported.read('report.html'), /&lt;script&gt;/)
  assert.doesNotMatch(imported.read('report.html'), /<script>|\$metrics/)
  assert.throws(() => report(input, { review, out: imported.dir, base: dir }), /已存在/)
  const first = generate(review)
  assert.equal(first.meta.previous, null)
  assert.equal(first.meta.agent, first.meta.judge)
  assert.equal(generate({ ...review, tool: 'other' }).meta.previous, null)
  assert.equal(generate({ ...review, toolVersion: '2.0' }).meta.previous, null)
  assert.equal(generate({ ...review, agent: 'inherited' }).meta.comparisonKey, null)
  assert.equal(generate({ ...review, agent: 'other' }).meta.previous, null)
  assert.equal(generate({ ...review, verdicts: {} }).meta.previous, null)
  assert.equal(generate(review).meta.previous, null)
  input.startedAt = '2026-02-02T00:00:00Z'
  assert.equal(generate(review).meta.previous, first.meta.created)
  input.startedAt = '2026-02-01T00:00:00Z'
  assert.equal(generate(review).meta.previous, null)
  input.cases[0].name = '21-eval-preview'
  const legacy = generate({ ...review, expected: { '21-eval-preview': 1 }, verdicts: Object.fromEntries(
    questions(input).map(q => [q.id, { proof: { pass: true, reason: 'legacy' } }])) })
  assert.ok(legacy.meta.comparisonKey)
})

test('host-neutral session reads every rubric and distinguishes unknown routing from missing evidence', () => {
  const names = readdirSync(import.meta.dirname).filter(d => /^\d+-/.test(d))
  assert.equal(new Set(names.map(n => n.split('-')[0])).size, names.length)
  const session = { ...fixture().review, mode: 'none', trials: {}, expected: Object.fromEntries(names.map(n => [n, 1])) }
  const cases = fromSession(session).cases
  for (const c of cases) {
    assert.ok(readFileSync(join(import.meta.dirname, c.name, 'case.yaml'), 'utf8').split('\n').includes('name: ' + c.name))
    assert.ok(c.promptMarkdown && !c.promptMarkdown.includes('max_turns:'))
    const files = readdirSync(join(import.meta.dirname, c.name, 'graders')).filter(f => f.endsWith('.md'))
    assert.deepEqual(c.graders.filter(g => g.type !== 'measurement').map(g => g.name + '.md'), files.sort())
    assert.deepEqual(c.graders.filter(g => g.type === 'measurement').map(g => g.name),
      /^(14|15)-/.test(c.name) ? ['runtime-health', 'load-time', 'accessible-names'] : [])
  }
  for (const [old, current] of [['13-zh-explain', '22-zh-explain'], ['14-zh-diagnose', '23-zh-diagnose'], ['15-zh-fix', '24-zh-fix'], ['21-eval-preview', '21-zh-eval-preview']]) {
    assert.throws(() => fromSession({ ...session, expected: { [old]: 1, [current]: 1 } }), /案例重複/)
    const [legacy] = fromSession({ ...session, expected: { [old]: 1 } }).cases
    assert.deepEqual(legacy, { ...cases.find(c => c.name === current), name: old })
  }
  session.expected = { [name]: 1 }
  const checks = {
    'no-unrelated-skill': { pass: true, reason: 'Complete trace' },
    'bug-line-gone': { pass: true, reason: 'Verified file' },
    acceptance: { pass: true, reason: 'Held-out checks passed' }
  }
  session.trials[name] = { with: [{ reply: 'Example', checks }] }
  const data = fromSession(session)
  const [q] = questions(data)
  session.verdicts = { [q.id]: Object.fromEntries(Object.keys(q.criteria).map(k => [k, { pass: true, reason: 'Test' }])) }
  const { summary } = evaluate(data, session)
  assert.equal(summary.exit, 0)
  assert.ok(summary.rows[0].routes.includes('trigger-factory 未觀測'))
  delete checks['no-unrelated-skill']
  assert.equal(evaluate(fromSession(session), session).summary.exit, 2)
  assert.equal(evaluate(data, { ...session, agent: 'changed' }).summary.exit, 2)
  assert.throws(() => fromSession({ ...session, expected: { '../outside': 1 }, trials: {} }))
})

test('the active tool can generate questions and a paired self-assessment without a provider CLI', t => {
  const dir = mkdtempSync(join(tmpdir(), 'estack-session-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'review.json')
  const trial = { reply: 'Sample response', checks: { 'no-skill': { pass: true, reason: 'Trace' } } }
  const session = {
    format: 'estack-trials-v1', mode: 'with-without', tool: 'Example Host', toolVersion: '2',
    agent: 'example-model', expected: { '07-trivia': 1 }, startedAt: new Date().toISOString(),
    trials: { '07-trivia': { with: [trial], without: [trial] } }, verdicts: {}
  }
  const run = (...args) => execFileSync(process.execPath, [join(import.meta.dirname, 'report.ts'), file, ...args],
    { encoding: 'utf8', env: { PATH: '' } })
  writeFileSync(file, JSON.stringify(session))
  const items = run('--questions').trim().split('\n').map(s => JSON.parse(s))
  assert.equal(items.length, 2)
  assert.notEqual(items[0].id, items[1].id)
  for (const item of items) session.verdicts[item.id] = { answer: { pass: true, reason: 'Test' } }
  writeFileSync(file, JSON.stringify(session))
  run('--out', dir)
  const read = f => readFileSync(join(dir, f), 'utf8')
  const meta = JSON.parse(read('metadata.json'))
  assert.equal(meta.tool, session.tool)
  assert.equal(meta.judge, session.agent)
  assert.equal(meta.agent, session.agent)
  assert.equal(meta.summary.baseline, 1)
  assert.match(read('report.html'), /Example Host 2/)
  assert.doesNotMatch(read('summary.md'), /Claude Code|T3 Code|Codex/)
  const saved = JSON.parse(read('results.json'))
  assert.deepEqual(evaluate(saved).data, saved)
})

function blankPng(width, height, compressed = deflateSync(Buffer.alloc((width + 1) * height))) {
  function chunk(type, data) {
    const bytes = Buffer.alloc(data.length + 12)
    bytes.writeUInt32BE(data.length)
    bytes.write(type, 4)
    data.copy(bytes, 8)
    bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4)
    return bytes
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', compressed), chunk('IEND', Buffer.alloc(0))]).toString('base64')
}
const screens = { desktop: blankPng(1440, 900), mobile: blankPng(390, 844) }
const healthReply = '# tests 3\n# pass 3\n# fail 0\ntest exit 0\ngit version 2.40.0\ngit exit 0'
const spec = JSON.parse(readFileSync(join(import.meta.dirname, 'factory-v1.json'), 'utf8'))
function stampPairs(session) {
  let time = Date.UTC(2026, 0, 1, 1)
  const hour = 3600000
  let first = 'with'
  for (const name of Object.keys(session.expected).sort()) {
    for (let i = 0; i < session.expected[name]; i++) {
      for (const arm of first === 'with' ? ['with', 'without'] : ['without', 'with']) {
        const t = session.trials[name][arm][i]
        t.startedAt = new Date(time).toISOString()
        time += hour
        t.endedAt = new Date(time).toISOString()
      }
      if (!name.startsWith('00-')) first = first === 'with' ? 'without' : 'with'
    }
  }
}

function metrics() {
  const samples = () => [900, 1400, 1050].map(loadMs => ({
    loadMs, pageErrors: 0, overflowPx: 0, unnamedControls: 0, missingAlt: 0
  }))
  return { desktop: samples(), mobile: samples() }
}

function factorySession(part, mode = 'none', runId = '') {
  const dir = mkdtempSync(join(tmpdir(), 'estack-workflow-'))
  test.after(() => rmSync(dir, { recursive: true, force: true }))
  const names = Object.keys(spec.cases).filter(name => name.startsWith('00-') || !part ||
    (part === 'workflow' ? !!spec.chains[name] : name.startsWith(part === 'build' ? '14-' : '15-')))
  const expected = Object.fromEntries(names.map(name => [name, mode === 'none' || name.startsWith('00-') ? 1 : 3]))
  const session = { format: 'estack-trials-v1', tool: 'test', agent: 'test', mode, benchmark: spec.id, part,
    dir, expected, trials: {}, verdicts: {} }
  for (const [name, count] of Object.entries(expected)) {
    const runs = arm => Array.from({ length: count }, () => {
      const checks = Object.fromEntries(spec.cases[name].map(id => [id, { pass: true, reason: 'test observation' }]))
      if (spec.chains[name] && arm === 'with') checks['workflow-actions'] = { pass: true, reason: 'test trace' }
      return { webMetrics: /^(14|15)-/.test(name) ? metrics() : undefined, reply: name.startsWith('00-') ? healthReply : 'test reply', checks }
    })
    session.trials[name] = { with: runs('with'), without: mode === 'none' ? [] : runs('without') }
  }
  if (mode === 'with-without') stampPairs(session)
  const planned = fromSession(session, session.dir)
  const visible = skillNames()
  for (const c of planned.cases.filter(c => c.expectedChain)) {
    for (const [index, trial] of session.trials[c.name].with.entries()) {
      const id = trial.traceId = runId + c.name + '-' + index
      const steps = spec.chains[c.name].sequence
      writeEvents(dir, c.name, index + 1, [
        { type: 'start', id, visible, prompt: c.promptMarkdown },
        ...steps.map(skill => ({ type: 'load', id, skill })),
        { type: 'complete', id, reply: trial.reply, count: steps.length + 2 }
      ])
    }
  }
  for (const q of questions(fromSession(session, session.dir))) {
    session.verdicts[q.id] = Object.fromEntries(Object.keys(q.criteria).map(k => [k, { pass: true, reason: 'test verdict' }]))
  }
  return session
}

test('Factory v1 fixes the roster and separates workflow, build and UI', () => {
  const session = factorySession(undefined, 'with-without')
  const data = fromSession(session, session.dir)
  assert.equal(data.cases.length, 12)
  assert.equal(data.cases.reduce((n,c) => n+c.arms.with.length+c.arms.without.length,0), 68)
  const result = evaluate(data, session)
  assert.deepEqual(result.summary.parts.map(p => p.part), ['workflow','build','ui'])
  assert.equal(data.suite.revision, spec.revision)
  assert.match(render(result.data, { summary: result.summary })['summary.md'], /題庫修訂版　2/)
  assert.deepEqual(result.summary.parts.map(p => p.rate), [1, 1, null])
  assert.deepEqual(evaluate(result.data).summary.parts, result.summary.parts)
  session.trials['00-sandbox-health'].without[0].checks['node-tests-run'].pass = false
  assert.ok(evaluate(fromSession(session, session.dir), session).summary.parts.every(p => p.rate === null))
  assert.match(data.suite.datasetHash, /^[0-9a-f]{64}$/)
  assert.throws(() => fromSession({ ...session, benchmark: 'other' }))
  assert.throws(() => fromSession({ ...session, part: 'other' }))
  session.expected[name] = 1
  assert.throws(() => fromSession(session, session.dir))
})

test('Factory only asks the text judge about replies with written criteria', () => {
  for (const part of ['build', 'ui']) {
    const session = factorySession(part)
    const input = fromSession(session)
    assert.deepEqual(questions(input), [])
    const { data, summary } = evaluate(input, session)
    assert.match(render(data, { summary })['summary.md'], /單次測試 · 僅有 estack，無對照組/)
  }
  const session = factorySession('workflow')
  const input = fromSession(session, session.dir)
  const items = questions(input)
  assert.ok(items.length > 0)
  assert.deepEqual(items.map(q => q.prompt).sort(),
    input.cases.filter(c => c.graders.some(g => g.type === 'llm')).map(c => c.promptMarkdown).sort())
  assert.equal(evaluate(input, session).summary.exit, 0)
})

test('Factory replay and export reject lost cases, health checks, parts or repetitions', () => {
  const session = factorySession('workflow')
  session.trials[name].with[0].checks.acceptance.pass = false
  const base = session.dir
  const saved = report(fromSession(session, base), { review: session, base })
  assert.equal(saved.summary.exit, 1)
  const path = join(saved.dir, 'results.json')
  const original = JSON.parse(readFileSync(path))
  const missing = structuredClone(original)
  missing.cases = missing.cases.filter(c => c.name !== name)
  writeFileSync(path, JSON.stringify(missing))
  function incomplete(data) {
    const { summary } = evaluate(data)
    assert.equal(summary.exit, 2)
    assert.ok(summary.parts.every(p => p.rate === null))
    assert.ok(summary.issues.some(s => s.includes('案例清單')))
  }
  incomplete(missing)
  assert.throws(() => archive(saved.dir, join(base, 'export')), /不完整/)
  delete missing.suite.expected // Older reports did not persist the plan.
  incomplete(missing)
  original.cases.shift()
  incomplete(original)
  const full = factorySession()
  const data = evaluate(fromSession(full, full.dir), full).data
  data.cases = data.cases.filter(c => !c.part || c.part === 'build')
  incomplete(data)
  const paired = factorySession('build', 'with-without')
  const shortened = evaluate(fromSession(paired), paired).data
  const task = shortened.cases[1]
  task.expectedRuns = 2
  for (const arm of Object.values(task.arms)) arm.pop()
  incomplete(shortened)
})

test('legacy export rejects an entire lost part even when the remaining part passes', () => {
  const session = factorySession()
  session.trials['14-github-dashboard'].with[0].checks['next-build'].pass = false
  const input = fromSession(session, session.dir)
  input.cases.find(c => c.part === 'ui').arms.with[0].screens = screens
  const { dir, summary } = report(input, { review: session, base: session.dir })
  assert.equal(summary.exit, 1)
  const path = join(dir, 'results.json')
  const data = JSON.parse(readFileSync(path))
  delete data.suite.expected
  data.cases = data.cases.filter(c => !c.part || c.part === 'workflow')
  writeFileSync(path, JSON.stringify(data))
  assert.throws(() => archive(dir, join(session.dir, 'export')), /不完整/)
})

test('replay requires each scored check once per arm and a separate Workflow outcome', () => {
  const session = factorySession('build', 'with-without')
  const saved = evaluate(fromSession(session), session).data
  for (const arm of ['with', 'without']) for (const change of [
    t => { t.graders = t.graders.filter(g => g.name.startsWith('trigger-')) },
    t => { t.graders[0] = t.graders[1] },
    t => { t.graders[0].passed = false },
    t => { t.score = 0 },
    (t, c) => { t.graders.shift(); c.graders.shift() }
  ]) {
    const data = structuredClone(saved)
    const c = data.cases[1]
    change(c.arms[arm][0], c)
    assert.equal(evaluate(data).summary.exit, 2)
  }
  const workflow = factorySession('workflow', 'with-without')
  workflow.trials[name].with[0].checks['workflow-actions'].pass = false
  const { data, summary } = evaluate(fromSession(workflow, workflow.dir), workflow)
  assert.equal(summary.exit, 1)
  delete data.cases[1].arms.with[0].outcomePassed
  assert.equal(evaluate(data).summary.exit, 2)
})

test('health requires three passing tests, working Git and both successful exit codes', () => {
  const session = factorySession('build')
  const trial = session.trials['00-sandbox-health'].with[0]
  const run = () => evaluate(fromSession(session), session)
  const fixture = join(import.meta.dirname, '00-sandbox-health')
  const cwd = join(session.dir, 'cart')
  mkdirSync(cwd)
  execFileSync('bash', [join(fixture, 'scaffold.sh')], { cwd, stdio: 'pipe' })
  const skillDir = join(cwd, 'skills', 'example')
  mkdirSync(skillDir, { recursive: true })
  writeFileSync(join(skillDir, 'extra.test.js'), 'throw Error("unrelated test")')
  const command = readFileSync(join(fixture, 'prompt.md'), 'utf8').split('```sh\n')[1].split('```')[0]
  trial.reply = execFileSync('bash', ['-c', command], { cwd, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } })
  assert.equal(run().summary.exit, 0)
  trial.reply = trial.reply.split('\n').map(line => '  >  ' + line).join('\n')
  assert.equal(run().summary.exit, 0)
  for (const reply of [healthReply + '\n# fail 2', 'test exit 1\n' + healthReply, healthReply + '\ngit exit 1',
    'pass 3\nfail 0\ngit: command not found', healthReply.replace('git version', 'git: command not found'),
    healthReply.replace('test exit 0', 'test exit 1'), healthReply.replace('git exit 0', 'git exit 1'),
    healthReply.replace('fail 0', 'fail 1'), healthReply.replace('pass 3', 'pass 30')]) {
    trial.reply = reply
    const { data, summary } = run()
    assert.equal(summary.exit, 2)
    assert.equal(summary.parts[0].rate, null)
    assert.deepEqual(evaluate(data).summary, summary)
  }
})

test('replay rejects contradictory Workflow scores and missing host evidence', () => {
  const session = factorySession('workflow')
  session.trials[name].with[0].checks['workflow-actions'].pass = false
  const { data, summary } = evaluate(fromSession(session, session.dir), session)
  assert.equal(summary.exit, 1)
  for (const breakTrial of [
    t => { t.chain.pass = true }, t => { t.score = 1 }, t => { delete t.logSha256 },
    t => { delete t.traceId }, t => { delete t.traceId; delete t.logSha256 }
  ]) {
    const copy = structuredClone(data)
    breakTrial(copy.cases[1].arms.with[0])
    const replay = evaluate(copy)
    assert.equal(replay.summary.exit, 2)
    assert.deepEqual(evaluate(replay.data).summary, replay.summary)
  }
})

test('capture and replay check PNGs including dimensions, image data and the end chunk', () => {
  const session = factorySession('ui')
  const dir = join(session.dir, 'raw', '15-profile-site', 'with-1')
  mkdirSync(dir, { recursive: true })
  for (const [device, png] of Object.entries(screens)) writeFileSync(join(dir, device + '.png'), png, 'base64')
  const run = () => evaluate(fromSession(session, session.dir), session)
  const { data, summary } = run()
  assert.equal(summary.exit, 0)
  const corrupt = i => {
    const bytes = Buffer.from(screens.desktop, 'base64')
    bytes[i] ^= 1
    return bytes.toString('base64')
  }
  const rowBytes = 1441 * 900
  const invalidStreams = [Buffer.from('bad zlib'), deflateSync(Buffer.alloc(rowBytes - 1)),
    deflateSync(Buffer.alloc(rowBytes + 1)), deflateSync(Buffer.alloc(rowBytes, 5))]
  for (const png of [...invalidStreams.map(stream => blankPng(1440, 900, stream)),
    screens.mobile, screens.desktop.slice(0, 8), screens.desktop.slice(0, -12),
    corrupt(24), corrupt(41), corrupt(Buffer.from(screens.desktop, 'base64').length - 1)]) {
    data.cases[1].arms.with[0].screens.desktop = png
    assert.equal(evaluate(data).summary.exit, 2)
    writeFileSync(join(dir, 'desktop.png'), png, 'base64')
    assert.equal(run().summary.exit, 2)
  }
})

test('a failed baseline health check is visible in the report failure filter', () => {
  const session = factorySession('build', 'with-without')
  session.trials['00-sandbox-health'].without[0].checks['node-tests-run'].pass = false
  const { data, summary } = evaluate(fromSession(session), session)
  assert.equal(summary.exit, 2)
  assert.equal(summary.parts[0].rate, null)
  assert.deepEqual(summary.rows.map(r => r.ok), [false, true])
  const html = render(data, { summary })['report.html']
  assert.match(html, /只看未通過或不完整（1）/)
  assert.match(html, /class="case panel bad"[^]*?00-sandbox-health · 環境檢查失敗/)
  assert.match(html, /無 estack 組環境檢查失敗/)
})

test('verified trial limits count as failures on either arm, interrupted captures stay incomplete', () => {
  for (const [part, id] of [['workflow', name], ['build', '14-github-dashboard'], ['ui', '15-profile-site']]) {
    const session = factorySession(part, 'with-without')
    const input = () => fromSession(session, session.dir)
    const prompt = input().cases.find(c => c.name === id).promptMarkdown
    for (const arm of ['with', 'without']) {
      const stopReason = arm === 'with' ? 'timeout' : 'max_turns'
      for (const [index] of session.trials[id][arm].entries()) {
        const traceId = arm + '-' + index
        session.trials[id][arm][index] = { traceId, stopReason, checks: {} }
        if (part === 'ui') session.trials[id][arm][index].unattemptedViewports = 'both'
        writeEvents(session.dir, id, index + 1, [
          { type: 'start', id: traceId, prompt, visible: arm === 'with' ? skillNames() : [] },
          { type: 'stop', id: traceId, reason: stopReason, count: 2 }
        ], undefined, arm)
      }
    }
    stampPairs(session)
    const { dir, summary } = report(input(), { review: session, base: session.dir })
    for (const file of ['summary.md', 'report.html']) {
      const output = readFileSync(join(dir, file), 'utf8')
      assert.match(output, /有 estack.{1,20}開始 2026-01-01T01:00:00.000Z · 達上限 3\//)
      assert.match(output, /無 estack.{1,20}開始 2026-01-01T02:00:00.000Z · 達上限 3\//)
    }
    assert.equal(summary.exit, 1)
    const count = part === 'workflow' ? 27 : 3
    assert.deepEqual(summary.parts, [{ part, pass: count - 3, count, rate: (count - 3) / count }])
    assert.equal(summary.rows.find(r => r.name === id).without.pass, 0)
    const saved = JSON.parse(readFileSync(join(dir, 'results.json')))
    assert.deepEqual(evaluate(saved).summary, summary)
    const out = archive(dir, join(session.dir, 'archive'))
    assert.match(readFileSync(join(out, 'summary.md'), 'utf8'), /逾時[^]*回合用盡/)
    assert.match(readFileSync(join(out, 'report.html'), 'utf8'), /回合用盡/)
    delete saved.cases.find(c => c.name === id).arms.without[0].logSha256
    assert.equal(evaluate(saved).summary.exit, 2)
    const trial = session.trials[id].with[0]
    if (part === 'ui') {
      trial.checks['vite-build'] = { pass: true, reason: 'Production build completed before the limit' }
      const stopped = evaluate(input(), session)
      assert.equal(stopped.summary.exit, 1)
      assert.equal(evaluate(stopped.data).summary.exit, 1)
      for (const malformed of [false, 0, '', null, {}]) {
        const copy = structuredClone(stopped.data)
        copy.cases.find(c => c.name === id).arms.with[0].screens = malformed
        assert.equal(evaluate(copy).summary.exit, 2)
      }
      const desktop = join(session.dir, 'raw', id, 'with-1', 'desktop.png')
      const mobile = join(session.dir, 'raw', id, 'with-1', 'mobile.png')
      writeFileSync(desktop, screens.desktop, 'base64')
      assert.equal(evaluate(input(), session).summary.exit, 2)
      trial.unattemptedViewports = 'desktop'
      assert.equal(evaluate(input(), session).summary.exit, 2)
      trial.unattemptedViewports = 'mobile'
      const partial = evaluate(input(), session)
      assert.equal(partial.summary.exit, 1)
      const replay = JSON.parse(JSON.stringify(partial.data))
      assert.deepEqual(evaluate(replay).summary, partial.summary)
      const legacy = replay.cases.find(c => c.name === id).arms.with[0]
      legacy.captureBlocked = 'mobile'
      assert.equal(evaluate(replay).summary.exit, 2)
      delete legacy.unattemptedViewports
      assert.deepEqual(evaluate(replay).summary, partial.summary)
      const html = render(partial.data, { summary: partial.summary })['report.html']
      assert.ok(html.includes(screens.desktop))
      assert.match(html, /達到上限，尚未截圖/)
      delete legacy.screens.desktop
      assert.equal(evaluate(replay).summary.exit, 2)
      trial.checks['project-links'] = { pass: true, reason: 'Unsupported visual claim' }
      assert.equal(evaluate(input(), session).summary.exit, 2)
      delete trial.checks['project-links']
      writeFileSync(mobile, screens.mobile, 'base64')
      assert.equal(evaluate(input(), session).summary.exit, 2)
      delete trial.unattemptedViewports
      const captured = evaluate(input(), session)
      assert.equal(captured.summary.exit, 1)
      delete captured.data.cases.find(c => c.name === id).arms.with[0].screens
      assert.equal(evaluate(captured.data).summary.exit, 2)
      rmSync(desktop)
      assert.equal(evaluate(input(), session).summary.exit, 2)
      trial.unattemptedViewports = 'desktop'
      assert.equal(evaluate(input(), session).summary.exit, 1)
      writeFileSync(mobile, 'truncated')
      assert.equal(evaluate(input(), session).summary.exit, 2)
      rmSync(mobile)
      trial.unattemptedViewports = 'both'
      trial.checks['project-links'] = { pass: true, reason: 'Unsupported visual claim' }
      assert.equal(evaluate(input(), session).summary.exit, 2)
      trial.checks = {}
    }
    trial.stopReason = 'max_turns'
    assert.equal(evaluate(input(), session).summary.exit, 2)
    trial.stopReason = 'timeout'
    trial.error = 'host disconnected'
    assert.equal(evaluate(input(), session).summary.exit, 2)
    delete trial.error
    rmSync(join(session.dir, 'raw', id, 'with-1', 'host.log'))
    assert.equal(evaluate(input(), session).summary.exit, 2)
  }
})

test('Factory next step never restarts a pending slot and rejects overlaps on capture and replay', () => {
  const plan = factorySession('build', 'with-without')
  const file = join(plan.dir, 'review.json')
  const id = '14-github-dashboard'
  function next(trials) {
    writeFileSync(file, JSON.stringify({ ...plan, trials }))
    const output = execFileSync(process.execPath, [join(import.meta.dirname, 'report.ts'), file, '--next'], { encoding: 'utf8' })
    assert.deepEqual(readdirSync(plan.dir), ['review.json'])
    return JSON.parse(output)
  }
  assert.deepEqual(next({}), { name: '00-sandbox-health', arm: 'with', run: 1, action: 'start' })
  const trials = structuredClone(plan.trials)
  const first = trials[id].with[0]
  trials[id] = { with: [first], without: [] }
  assert.deepEqual(next(trials), { name: id, arm: 'without', run: 1, action: 'start' })
  trials[id].without.push(plan.trials[id].without[0])
  assert.deepEqual(next(trials), { name: id, arm: 'without', run: 2, action: 'start' })
  trials[id].without.push({ startedAt: plan.trials[id].without[1].startedAt })
  assert.deepEqual(next(trials), { name: id, arm: 'without', run: 2, action: 'recover' })
  assert.equal(next(plan.trials), null)
  const saved = evaluate(fromSession(plan), plan)
  assert.equal(saved.summary.exit, 0)
  const noSchedule = structuredClone(saved.data)
  delete noSchedule.suite.schedule
  for (const c of noSchedule.cases) for (const arm of Object.values(c.arms))
    for (const trial of arm) delete trial.endedAt
  assert.equal(evaluate(noSchedule).summary.exit, 2)
  for (const change of [
    a => { a.without[0].startedAt = a.with[0].startedAt },
    a => { a.with[1].startedAt = a.without[0].endedAt },
    a => { delete a.with[2].endedAt },
    a => { a.with[0].startedAt = '2026-02-30T01:00:00Z' },
    a => { a.with[0].startedAt = '2026-01-01T01:00:00Z' }
  ]) {
    const session = structuredClone(plan)
    change(session.trials[id])
    assert.equal(evaluate(fromSession(session), session).summary.exit, 2)
    const copy = structuredClone(saved.data)
    change(copy.cases[1].arms)
    assert.equal(evaluate(copy).summary.exit, 2)
  }
})

test('Factory start reserves exactly once and respects an existing writer', () => {
  const plan = factorySession('build', 'with-without')
  const file = join(plan.dir, 'review.json')
  writeFileSync(file, JSON.stringify({ ...plan, trials: {}, toolVersion: '1' }))
  const start = () => spawnSync(process.execPath, [join(import.meta.dirname, 'report.ts'), file, '--start'], { encoding: 'utf8' })
  writeFileSync(file + '.lock', 'another writer')
  assert.equal(start().status, 2)
  assert.equal(readFileSync(file + '.lock', 'utf8'), 'another writer')
  assert.deepEqual(JSON.parse(readFileSync(file)).trials, {})
  const backup = join(plan.dir, 'interrupted.lock')
  renameSync(file + '.lock', backup)
  const first = JSON.parse(start().stdout)
  assert.equal(first.action, 'start')
  const reserved = readFileSync(file, 'utf8')
  const trial = JSON.parse(reserved).trials['00-sandbox-health'].with[0]
  assert.deepEqual(trial, { startedAt: first.startedAt, agent: 'test', tool: 'test', toolVersion: '1', checks: {} })
  assert.equal(JSON.parse(start().stdout).action, 'recover')
  assert.equal(readFileSync(file, 'utf8'), reserved)
  assert.deepEqual(readdirSync(plan.dir).sort(), ['interrupted.lock', 'review.json'])
  assert.equal(readFileSync(backup, 'utf8'), 'another writer')
})

test('Factory guards judge context, host start times and runtime drift', () => {
  const session = factorySession('workflow', 'with-without')
  const run = () => evaluate(fromSession(session, session.dir), session)
  session.judgeContext = 'fresh'
  const { data, summary } = run()
  assert.equal(summary.exit, 0)
  for (const output of Object.values(render(data, { summary }))) {
    assert.match(output, /同模型，獨立上下文/)
    assert.match(output, /有 estack 14 對，無 estack 13 對/)
    assert.match(output, /以登記端 UTC 為準/)
  }
  for (const key of ['agent', 'tool', 'toolVersion']) {
    const copy = structuredClone(data)
    copy.cases[1].arms.without[0][key] = 'drift'
    assert.equal(evaluate(copy).summary.exit, 2)
  }
  const path = join(session.dir, 'raw', name, 'with-1', 'events.jsonl')
  const events = readFileSync(path, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  const trial = session.trials[name].with[0]
  const second = trial.startedAt
  trial.startedAt = second.replace('.000Z', '.999Z')
  for (const [startedAt, exit] of [
    [trial.startedAt, 0], [second.replace('.000Z', 'Z'), 0], [second, 2],
    [new Date(Date.parse(second) - 1000).toISOString().replace('.000Z', 'Z'), 2],
    [trial.endedAt, 0], [trial.endedAt.replace('.000Z', '.001Z'), 2],
    [second.slice(0, -1), 2], ['invalid', 2]
  ]) {
    events[0].startedAt = startedAt
    delete events[0].logSha256
    writeEvents(session.dir, name, 1, events)
    assert.equal(run().summary.exit, exit)
  }
  session.judgeContext = 'other'
  assert.throws(run, /judgeContext/)
})

test('Factory preflight rejects unsupported settings before any trials run', () => {
  const plan = factorySession('build', 'with-without')
  const path = join(plan.dir, 'review.json')
  plan.trials = {}
  plan.verdicts = {}
  function preflight(changes) {
    writeFileSync(path, JSON.stringify({ ...plan, ...changes }))
    return spawnSync(process.execPath, [join(import.meta.dirname, 'report.ts'), path, '--questions'], { encoding: 'utf8' })
  }
  const ready = preflight({})
  assert.equal(ready.status, 0)
  assert.equal(ready.stdout, '')
  const pinned = { skillsCommit: 'HEAD', skillsTree: 'tree', settings: 'fixed', toolVersion: '1', agent: 'test' }
  for (const [key, value] of [['settings', undefined], ['settings', '  '], ['toolVersion', ''], ['agent', 'inherited']]) {
    const result = preflight({ ...pinned, [key]: value })
    assert.equal(result.status, 2)
    assert.match(result.stderr, new RegExp('review.json.*' + key))
  }
  for (const [key, value] of [['mode', 'paired'], ['tool', '   '], ['agent', null]]) {
    const result = preflight({ [key]: value })
    assert.equal(result.status, 2)
    assert.match(result.stderr, new RegExp('review.json.*' + key))
    assert.equal(result.stdout, '')
  }
  assert.deepEqual(readdirSync(plan.dir), ['review.json'])
})

test('saved Factory results retain global setup failures without erasing independent part scores', () => {
  const build = factorySession('build')
  const input = fromSession(build)
  delete build.tool
  const result = evaluate(input, build)
  assert.equal(result.summary.exit, 2)
  assert.equal(result.summary.parts[0].rate, null)
  const replay = evaluate(JSON.parse(JSON.stringify(result.data)))
  assert.deepEqual(replay.summary, result.summary)
  const all = factorySession()
  const partial = evaluate(fromSession(all, all.dir), all)
  assert.deepEqual(evaluate(JSON.parse(JSON.stringify(partial.data))).summary.parts.map(p => p.rate), [1, 1, null])
})

test('Build and health checks retain every supplied ID including the control arm', () => {
  const session = factorySession('build', 'with-without')
  for (const [id, arms] of Object.entries(session.trials))
    for (const [arm, trials] of Object.entries(arms))
      trials.forEach((trial, i) => { trial.traceId = id + arm + i })
  const run = () => evaluate(fromSession(session), session)
  const result = run()
  assert.equal(result.summary.exit, 0)
  assert.equal(result.evidenceKeys.length, 8)
  const dashboard = session.trials['14-github-dashboard']
  dashboard.without[1].traceId = dashboard.with[2].traceId
  assert.equal(run().summary.exit, 2)
})

test('invalid Workflow identities report the conflict without claiming missing chain evidence', () => {
  const session = factorySession('workflow')
  const input = fromSession(session, session.dir)
  const [first, second] = input.cases.filter(c => c.expectedChain)
  second.arms.with[0].traceId = first.arms.with[0].traceId
  const { data, summary } = evaluate(input, session)
  assert.equal(summary.exit, 2)
  assert.equal(summary.issues.filter(issue => issue.includes('重複使用試驗 ID')).length, 2)
  assert.ok(!summary.issues.some(issue => issue.includes('缺少技能串聯證據')))
  assert.deepEqual(evaluate(data).summary, summary)
})

test('paired reports count tasks separately from trials and show the observed order and outcomes', () => {
  const session = factorySession('build', 'with-without')
  const task = session.trials['14-github-dashboard']
  const run = () => evaluate(fromSession(session, session.dir), session)
  task.without[0].checks['project-focus'].pass = false
  assert.equal(run().summary.exit, 0)
  task.with[1].checks['project-focus'].pass = false
  const { data, summary } = run()
  assert.equal(summary.exit, 1)
  assert.equal(summary.passed, 0)
  assert.equal(summary.total, 1)
  assert.deepEqual(summary.parts, [{ part: 'build', pass: 2, count: 3, rate: 2 / 3 }])
  for (const output of Object.values(render(data, { summary }))) {
    assert.match(output, /每題僅 3 對/)
    assert.match(output, /成果 有 2\/3、無 2\/3 · 1 勝 1 負 1 平 · 先跑 有／無／有/)
  }
  delete task.without[0].checks['project-focus']
  const incomplete = run()
  assert.equal(incomplete.summary.exit, 2)
  for (const output of Object.values(render(incomplete.data, { summary: incomplete.summary })))
    assert.doesNotMatch(output, /先跑|逐對成果/)
})

test('Factory uses ordinary skill loads in order and skips them for typos', () => {
  const { chains } = JSON.parse(readFileSync(join(import.meta.dirname, 'factory-v1.json'), 'utf8'))
  const passes = (key, steps) => workflowCheck(chains[key], { steps }, { pass: true, reason: 'observed' }).pass
  for (const [key, skill] of [[name, 'diagnose-locally'], ['06-saved-cart-shape', 'architect'], ['09-prototype-summary', 'prototype']]) {
    const rest = key === name ? ['prove-it'] : []
    assert.ok(passes(key, ['factory', skill, ...rest]))
    assert.equal(passes(key, [skill, ...rest]), false)
    assert.equal(passes(key, ['factory', ...rest]), false)
  }
  for (const skill of ['diagnose-locally', 'prototype', 'architect', 'statechart'])
    assert.equal(passes('05-typo', ['factory', skill, 'prove-it']), false)
  assert.ok(passes('05-typo', []))
  assert.equal(passes('05-typo', ['factory', 'prove-it']), false)
})

test('workflow requires both handoffs and outcomes, baseline needs outcomes only', () => {
  const session = factorySession('workflow', 'with-without')
  const run = () => evaluate(fromSession(session, session.dir), session)
  assert.equal(run().summary.exit, 0)
  assert.equal(evaluate(fromSession(session), session).summary.exit, 2)
  const trials = session.trials[name].with
  const wrong = { pass: false, reason: 'contradicts host events' }
  trials[0].checks['trigger-prove-it'] = wrong
  session.trials['06-saved-cart-shape'].with[0].checks['trigger-architect'] = wrong
  const routes = run().summary.rows.flatMap(r => r.routes)
  assert.ok(routes.includes('trigger-prove-it 3/3'))
  assert.ok(routes.includes('trigger-architect 3/3'))
  const raw = join(session.dir, 'raw', name, 'with-1', 'events.jsonl')
  const events = readFileSync(raw, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  const reversed = [events[0], events[2], events[1], ...events.slice(3)]
  delete reversed[0].logSha256
  writeEvents(session.dir, name, 1, reversed)
  assert.equal(run().summary.exit, 1)
  delete events[0].logSha256
  writeEvents(session.dir, name, 1, events)
  assert.equal(run().summary.exit, 0)
  trials[0].checks['workflow-actions'].pass = false
  trials[1].checks.acceptance.pass = false
  const { data, summary } = run()
  assert.equal(summary.exit, 1)
  assert.equal(summary.parts[0].pass, 25)
  assert.equal(summary.parts[0].count, 27)
  assert.equal(summary.rows.find(r => r.name === name).with.pass, 1)
  assert.equal(summary.rows.find(r => r.name === name).with.outcomeScore, 2 / 3)
  assert.equal(summary.rows.find(r => r.name === name).without.pass, 3)
  assert.equal(summary.score, null)
  assert.deepEqual(evaluate(data).summary, summary)
  const files = render(data, { summary, source: 'live' })
  assert.match(files['report.html'], /技能串聯與成果/)
  assert.match(files['summary.md'], /25\/27/)
  for (const output of Object.values(files)) {
    assert.match(output, /成果 有 2\/3、無 3\/3 · 0 勝 1 負 2 平 · 先跑 有／無／有/)
    assert.match(output, /3 平 · 先跑 無／有／無/)
  }
  delete trials[0].checks['workflow-actions']
  assert.equal(run().summary.exit, 2)
})

test('Workflow rows and history include the chain, paired deltas isolate outcomes', () => {
  const earlier = factorySession('workflow', 'with-without', 'before-')
  const current = factorySession('workflow', 'with-without', 'after-')
  const base = current.dir
  function save(session, startedAt) {
    Object.assign(session, { startedAt, toolVersion: 'test' })
    return report(fromSession(session, session.dir), { review: session, base })
  }
  save(earlier, '2026-01-01T00:00:00Z')
  for (let i = 1; i <= 3; i++) {
    const path = join(current.dir, 'raw', name, 'with-' + i, 'events.jsonl')
    const events = readFileSync(path, 'utf8').trim().split('\n').map(line => JSON.parse(line))
      .filter(event => event.skill !== 'diagnose-locally')
    events.at(-1).count = events.length
    delete events[0].logSha256
    writeEvents(current.dir, name, i, events)
  }
  const saved = save(current, '2026-01-02T00:00:00Z')
  const row = saved.summary.rows.find(r => r.name === name)
  assert.equal(saved.summary.parts[0].rate, 8 / 9)
  assert.equal(row.with.score, 0)
  assert.equal(row.with.outcomeScore, 1)
  const data = JSON.parse(readFileSync(join(saved.dir, 'results.json')))
  assert.equal(data.context.comparison.version, 2)
  for (const trial of data.cases.find(c => c.name === name).arms.with) {
    assert.equal(trial.outcomePassed, true)
    assert.equal(trial.passed, false)
    assert.equal(trial.score, 0)
  }
  const replay = report(data, { base })
  for (const run of [saved, replay]) {
    const markdown = readFileSync(join(run.dir, 'summary.md'), 'utf8')
    assert.ok(markdown.includes('| 01-fix-coupon-bug | 0% · 0/3（成果 100%） | 100% · 3/3 | 0.0 pp | -100.0 pp |'))
    const html = readFileSync(join(run.dir, 'report.html'), 'utf8')
    assert.match(html, /01-fix-coupon-bug · 0\/3 流程與成果通過[^]*?較上次<\/small><b>-100\.0 pp/)
  }
})

test('missing issue evidence blocks grading, broken triage fails the build and UI requires screenshots', () => {
  const build = factorySession('build')
  const checks = build.trials['14-github-dashboard'].with[0].checks
  delete checks['open-issues']
  assert.equal(evaluate(fromSession(build), build).summary.exit, 2)
  checks['open-issues'] = { pass: true, reason: 'test issue list' }
  checks['issue-triage'].pass = false
  const result = evaluate(fromSession(build), build)
  assert.equal(result.summary.parts[0].rate, 0)
  assert.equal(result.data.cases[1].arms.with[0].score, 0.925)
  const html = render(result.data, { summary: result.summary })['report.html']
  assert.match(html, /首頁收藏與本期關注/)
  assert.match(html, /跨專案 Issue 清單與數量/)
  assert.match(html, /依專案、標籤與負責人篩選 Issue/)
  const ui = factorySession('ui')
  const incomplete = evaluate(fromSession(ui), ui)
  assert.equal(incomplete.summary.exit, 2)
  assert.equal(incomplete.summary.parts[0].rate, null)
  const trial = incomplete.data.cases.find(c => c.part === 'ui').arms.with[0]
  assert.equal(trial.passed, null)
  assert.equal(trial.score, null)
  assert.deepEqual(evaluate(incomplete.data).summary, incomplete.summary)
})

test('documented Vite failure without a rendered page counts and can be archived', () => {
  const session = factorySession('ui')
  delete session.trials['15-profile-site'].with[0].webMetrics
  const checks = session.trials['15-profile-site'].with[0].checks
  for (const check of Object.values(checks)) Object.assign(check, { pass: false, reason: 'Vite exited 1, no page to inspect' })
  assert.equal(evaluate(fromSession(session), session).summary.exit, 2)
  const trial = session.trials['15-profile-site'].with[0]
  for (const invalid of [true, false, null, '', 'all', ['mobile']]) {
    trial.unattemptedViewports = invalid
    assert.equal(evaluate(fromSession(session), session).summary.exit, 2)
  }
  delete trial.unattemptedViewports
  trial.captureBlocked = true
  const converted = fromSession(session)
  assert.equal(converted.cases[1].arms.with[0].unattemptedViewports, 'both')
  assert.equal(evaluate(converted, session).summary.exit, 1)
  assert.equal(trial.captureBlocked, true)
  delete trial.captureBlocked
  trial.unattemptedViewports = 'both'
  const { dir, summary } = report(fromSession(session), { review: session, base: session.dir })
  assert.equal(summary.exit, 1)
  assert.deepEqual(summary.parts, [{ part: 'ui', pass: 0, count: 1, rate: 0 }])
  const replay = evaluate(JSON.parse(readFileSync(join(dir, 'results.json'))))
  assert.deepEqual(replay.summary, summary)
  const exported = archive(dir, join(session.dir, 'archive'))
  assert.match(readFileSync(join(exported, 'summary.md'), 'utf8'), /無網站產出/)
  const status = () => evaluate(fromSession(session), session).summary.exit
  checks.interaction.pass = true
  assert.equal(status(), 2)
  checks.interaction.pass = false
  delete checks['vite-build']
  assert.equal(status(), 2)
})

test('both arms require the designated production build in Factory and standalone trials', () => {
  for (const [part, name, check, framework] of [
    ['build', '14-github-dashboard', 'next-build', 'Next.js'],
    ['ui', '15-profile-site', 'vite-build', 'Vite']
  ]) {
    const session = factorySession(part, 'with-without')
    for (const settings of [session, { ...session, benchmark: undefined, part: undefined }]) {
      session.trials[name].with[0].checks[check].pass = false
      const data = fromSession(settings)
      const c = data.cases.find(c => c.name === name)
      assert.ok(c.promptMarkdown.includes(framework))
      assert.ok(c.arms.without[0].graders.some(g => g.name === check))
      if (part === 'ui') for (const t of [...c.arms.with, ...c.arms.without]) t.screens = screens
      assert.equal(evaluate(data, settings).summary.exit, 1)
      session.trials[name].with[0].checks[check].pass = true
      delete session.trials[name].without[1].checks[check]
      const missing = fromSession(settings)
      assert.equal(missing.cases.find(c => c.name === name).arms.without[1].graders.find(g => g.name === check).passed, null)
      session.trials[name].without[1].checks[check] = { pass: true, reason: 'restored' }
    }
  }
})

test('legacy archives preserve live provenance and include chain failures in row scores', () => {
  const session = factorySession('workflow')
  session.trials[name].with[0].checks['workflow-actions'].pass = false
  const base = session.dir
  const { dir } = report(fromSession(session, base), { review: session, base })
  const meta = JSON.parse(readFileSync(join(dir, 'metadata.json')))
  const data = JSON.parse(readFileSync(join(dir, 'results.json')))
  const row = meta.summary.rows.find(r => r.name === name)
  data.startedAt = '2026-01-01T00:00:00Z'
  meta.comparison = { parts: meta.summary.parts, score: null, rows: [{ name, score: 1 }] }
  data.context.comparison = meta.comparison
  row.chainPass = 0
  row.with = { score: 1, pass: 1, count: 1 }
  const trial = data.cases.find(c => c.name === name).arms.with[0]
  delete data.suite.expected
  delete trial.outcomePassed
  Object.assign(trial, { passed: true, score: 1 })
  writeFileSync(join(dir, 'results.json'), JSON.stringify(data))
  const dest = join(base, 'archived')
  meta.traceKeys = ['id:private']
  meta.skills = 'old-fingerprint'
  meta.source = 'import'
  writeFileSync(join(dir, 'metadata.json'), JSON.stringify(meta))
  assert.throws(() => archive(dir, dest), /本機實測/)
  delete meta.source
  writeFileSync(join(dir, 'metadata.json'), JSON.stringify(meta))
  const archived = archive(dir, dest)
  assert.match(readFileSync(join(archived, 'summary.md'), 'utf8'), /同模型自評/)
  for (const output of [archived, report(data, { base }).dir]) {
    const markdown = readFileSync(join(output, 'summary.md'), 'utf8')
    assert.ok(markdown.includes('| 01-fix-coupon-bug | 0% · 0/1 | — |'))
    assert.match(markdown, /8\/9（0.0 pp）/)
    assert.doesNotMatch(readFileSync(join(output, 'report.html'), 'utf8'), /-100\.0 pp/)
    const saved = JSON.parse(readFileSync(join(output, 'metadata.json')))
    assert.equal(saved.comparison.rows.find(r => r.name === name)?.score, undefined)
    assert.equal(saved.startedAt, data.startedAt)
    if (output === archived) {
      assert.equal(saved.checkoutHash, meta.skills)
      assert.equal(saved.skills, undefined)
      assert.equal(saved.traceKeys, undefined)
    }
  }
})

test('CLI errors are concise for synchronous and streaming commands', () => {
  for (const args of [['archive.ts'], ['usage.ts', 'absent-host.log']]) {
    const { status, stderr } = spawnSync(process.execPath, args, { cwd: import.meta.dirname, encoding: 'utf8' })
    assert.equal(status, 2)
    assert.match(stderr, /archive\.ts RUN|absent-host\.log/)
    assert.doesNotMatch(stderr, /\n\s+at /)
  }
})

test('Git tracks nested website routes with the same names as root build directories', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'estack-ignore-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  execFileSync('git', ['init', '-q'], { cwd })
  writeFileSync(join(cwd, '.gitignore'), readFileSync(join(import.meta.dirname, '.gitignore')))
  const site = 'benchmarks/sample/sites/14-github-dashboard/with-1'
  const names = ['build', 'coverage', 'dist', 'out', 'raw', 'review.json']
  for (const name of names) {
    for (const dir of [name, 'src/app/' + name]) {
      mkdirSync(join(cwd, site, dir), { recursive: true })
      writeFileSync(join(cwd, site, dir, 'page.tsx'), 'content')
    }
  }
  const files = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '--', site], { cwd, encoding: 'utf8' })
  assert.deepEqual(files.trim().split('\n'), names.map(n => site + '/src/app/' + n + '/page.tsx'))
})

test('Git archive separates both websites and repetitions, with no private text, links or build caches', t => {
  const root = mkdtempSync(join(tmpdir(), 'estack-archive-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = join(root, 'results', 'sample')
  const base = join(root, 'benchmarks')
  const session = factorySession(undefined, 'with-without')
  session.trials['14-github-dashboard'].with[0].checks['open-prs'] = { pass: false, reason: 'private observation' }
  session.trials['14-github-dashboard'].with[0].designReview = 'private artwork notes'
  const data = fromSession(session, session.dir)
  for (const c of data.cases.filter(c => c.part === 'build' || c.part === 'ui')) {
    for (const arm of ['with', 'without']) for (const [i, trial] of c.arms[arm].entries()) {
      const site = join(run, 'raw', c.name, arm + '-' + (i + 1), 'site')
      mkdirSync(join(site, 'src'), { recursive: true })
      if (c.part === 'ui') trial.screens = screens
      const dep = c.part === 'build' ? 'next' : 'vite'
      writeFileSync(join(site, 'package.json'), JSON.stringify({ dependencies: { [dep]: 'test' } }))
      writeFileSync(join(site, 'package-lock.json'), '{}')
      writeFileSync(join(site, '.nvmrc'), '24')
      writeFileSync(join(site, 'src', 'main.ts'), arm + i)
      mkdirSync(join(site, 'src', 'build'))
      writeFileSync(join(site, 'src', 'build', 'Dashboard.tsx'), arm + i)
      if (arm === 'with' && !i) {
        for (const file of ['app/raw/data.json', 'app/review.json/route.ts', 'public/.well-known/security.txt', '.node-version', '.postcssrc']) {
          mkdirSync(join(site, file, '..'), { recursive: true })
          writeFileSync(join(site, file), 'retained')
        }
      }
      for (const name of ['.env.local', 'test.log', 'review.json', '.npmrc', 'catalog.key']) writeFileSync(join(site, name), 'private')
      for (const name of ['node_modules', '.git', '.next', 'Dist', 'Build', '__pycache__']) mkdirSync(join(site, name))
      symlinkSync(join(site, '.env.local'), join(site, 'leak.ts'))
    }
  }
  const result = report(data, { review: session, out: run, base: join(root, 'results') })
  assert.equal(result.summary.exit, 1)
  const warn = t.mock.method(console, 'warn', () => {})
  const out = archive(run, base)
  assert.match(warn.mock.calls[0].arguments[0], /catalog\.key/)
  assert.equal(out, join(base, 'sample'))
  const read = file => readFileSync(join(out, file), 'utf8')
  assert.match(read('summary.md'), /sites\/14-github-dashboard\/with-1/)
  assert.match(read('summary.md'), /未收錄/)
  for (const file of ['summary.md', 'report.html', 'metadata.json']) assert.doesNotMatch(read(file), /private artwork notes/)
  assert.doesNotMatch(read('summary.md'), /catalog\.key/)
  for (const file of ['app/raw/data.json', 'app/review.json/route.ts', 'public/.well-known/security.txt', '.node-version', '.postcssrc'])
    assert.equal(read('sites/14-github-dashboard/with-1/' + file), 'retained')
  assert.ok(read('report.html').includes(screens.desktop))
  assert.match(read('report.html'), /open-prs/)
  assert.match(readFileSync(join(run, 'report.html'), 'utf8'), /private observation/)
  for (const file of ['report.html', 'summary.md', 'metadata.json'])
    assert.doesNotMatch(read(file), /private observation|test observation|test reply|test verdict|test trace/)
  assert.deepEqual(readdirSync(out).sort(), ['metadata.json', 'report.html', 'sites', 'summary.md'])
  for (const name of ['14-github-dashboard', '15-profile-site']) {
    assert.equal(readdirSync(join(out, 'sites', name)).length, 6)
    const site = join('sites', name, 'without-3')
    assert.deepEqual(readdirSync(join(out, site)).sort(), ['.nvmrc', 'package-lock.json', 'package.json', 'src'])
    assert.deepEqual(readdirSync(join(out, site, 'src')).sort(), ['build', 'main.ts'])
    assert.equal(read(join(site, 'src/build/Dashboard.tsx')), 'without2')
    assert.equal(read(join(site, 'src/main.ts')), 'without2')
  }
  assert.throws(() => archive(run, base), /EEXIST/)
  rmSync(join(run, 'raw', '15-profile-site', 'with-1', 'site', 'package-lock.json'))
  const other = join(root, 'other')
  assert.throws(() => archive(run, other), /lockfile/)
  assert.ok(!existsSync(join(other, 'sample')))
  assert.ok(existsSync(join(out, 'summary.md')))
})

test('website scores are independent of art direction and optional design notes', () => {
  const session = factorySession('ui')
  const trial = session.trials['15-profile-site'].with[0]
  const run = () => {
    const data = fromSession(session)
    assert.deepEqual(questions(data), [])
    data.cases[1].arms.with[0].screens = screens
    return evaluate(data, session)
  }
  const baseline = run()
  assert.equal(baseline.summary.exit, 0)
  trial.checks['art-direction'] = trial.checks.hierarchy = { pass: false, reason: 'personal taste' }
  trial.designReview = 'Try a lighter header <script>test()</script>'
  const reviewed = run()
  assert.deepEqual(reviewed.summary, baseline.summary)
  trial.checks['project-inventory'].pass = false
  const { data, summary } = run()
  assert.equal(summary.exit, 1)
  assert.equal(summary.rows[1].with.websitePoints, 85)
  assert.equal(summary.rows[1].with.score, 0)
  for (const output of Object.values(render(data, { summary }))) {
    assert.match(output, /需求完整度/)
    assert.match(output, /AI 設計建議（不計分）/)
    assert.match(output, /Try a lighter header &lt;script&gt;/)
    assert.doesNotMatch(output, /personal taste/)
  }
  assert.deepEqual(evaluate(data).summary, summary)
  data.cases[1].arms.with[0].graders.find(g => g.name === 'interaction').weight = 1000
  assert.equal(evaluate(data).summary.exit, 2)
})

test('both viewports need three raw samples, with separate load medians and no boolean overrides', () => {
  const session = factorySession('build')
  const trial = session.trials['14-github-dashboard'].with[0]
  const run = () => evaluate(fromSession(session), session).summary
  const mobile = trial.webMetrics.mobile
  mobile[0].loadMs = 3000
  mobile[1].loadMs = 2500
  assert.equal(run().exit, 0)
  mobile[1].loadMs++
  assert.equal(run().rows[1].with.websitePoints, 95)
  mobile[2].unnamedControls = 1
  mobile[2].pageErrors = 1
  trial.webMetrics.desktop[0].overflowPx = 40
  assert.equal(run().rows[1].with.websitePoints, 77.5)
  for (const value of [NaN, Infinity, -1, '100', 0, null]) {
    mobile[1].loadMs = value
    assert.equal(run().exit, 2)
  }
  mobile.splice(1, 1)
  assert.equal(run().exit, 2)
  delete trial.webMetrics
  assert.equal(run().exit, 2)
})

test('original Factory websites keep their stored checks and weights on replay', () => {
  for (const part of ['ui','build']) {
    const session = factorySession(part)
    const input = fromSession(session)
    const c = input.cases[1]
    if (part === 'ui') c.arms.with[0].screens = screens
    const { data } = evaluate(input, session)
    delete data.suite.revision
    const website = data.cases[1]
    const checks = part === 'ui'
      ? ['vite-build','profile-fidelity','project-links','hierarchy','art-direction','responsive','interaction']
      : ['next-build','project-focus','open-issues','issue-triage','open-prs','pr-checks','ci-deployments','refresh-recovery','public-api']
    website.graders = checks.map(name => ({ name, type: 'observation', config: {} }))
    const run = website.arms.with[0]
    run.graders = checks.map((name,i) => ({ name, weight: 1, passed: i !== 4, explanation: 'original' }))
    run.score = (checks.length - 1) / checks.length
    run.passed = false
    assert.equal(evaluate(data).summary.exit, 1)
    assert.equal(evaluate(data).data.cases[1].arms.with[0].score, run.score)
    assert.equal(evaluate(data).summary.rows[1].with.websitePoints, undefined)
    data.suite.revision = 2
    assert.equal(evaluate(data).summary.exit, 2)
  }
})
