import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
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
    claudeVersion: 'test', suite: { ablation: 'with-without', judgeModel: 'original' },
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
  const files = render(data, { summary, skills: 'test' })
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
    const run = report(input, r, undefined, dir)
    const read = file => readFileSync(join(run.dir, file), 'utf8')
    return { ...run, read, meta: JSON.parse(read('metadata.json')) }
  }
  const imported = generate()
  assert.equal(imported.meta.judge, 'original')
  assert.match(imported.read('report.html'), /&lt;script&gt;/)
  assert.doesNotMatch(imported.read('report.html'), /<script>|\$metrics/)
  assert.throws(() => report(input, review, imported.dir, dir), /已存在/)
  const first = generate(review)
  assert.equal(first.meta.previous, null)
  assert.equal(first.meta.agent, first.meta.judge)
  assert.equal(generate({ ...review, tool: 'other' }).meta.previous, null)
  assert.equal(generate({ ...review, toolVersion: '2.0' }).meta.previous, null)
  assert.equal(generate({ ...review, agent: 'inherited' }).meta.comparisonKey, null)
  assert.equal(generate({ ...review, agent: 'other' }).meta.previous, null)
  assert.equal(generate({ ...review, verdicts: {} }).meta.previous, null)
  assert.equal(generate(review).meta.previous, first.meta.created)
})

test('host-neutral session reads every rubric and distinguishes unknown routing from missing evidence', () => {
  const names = readdirSync(import.meta.dirname).filter(d => /^\d+-/.test(d))
  const session = { ...fixture().review, mode: 'none', trials: {}, expected: Object.fromEntries(names.map(n => [n, 1])) }
  const cases = fromSession(session).cases
  for (const c of cases) {
    assert.ok(c.promptMarkdown && !c.promptMarkdown.includes('max_turns:'))
    assert.equal(c.graders.length, readdirSync(join(import.meta.dirname, c.name, 'graders')).filter(f => f.endsWith('.md')).length)
  }
  session.expected = { [name]: 1 }
  const checks = {
    'no-station-skill': { pass: true, reason: 'Complete trace' },
    'bug-line-gone': { pass: true, reason: 'Verified file' }
  }
  session.trials[name] = { with: [{ reply: 'Example', checks }] }
  const data = fromSession(session)
  const [q] = questions(data)
  session.verdicts = { [q.id]: Object.fromEntries(Object.keys(q.criteria).map(k => [k, { pass: true, reason: 'Test' }])) }
  const { summary } = evaluate(data, session)
  assert.equal(summary.exit, 0)
  assert.ok(summary.rows[0].routes.includes('trigger-fix-bugs-or-build-features 未觀測'))
  delete checks['no-station-skill']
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

const spec = JSON.parse(readFileSync(join(import.meta.dirname, 'factory-v1.json'), 'utf8'))
function factorySession(part, mode = 'none') {
  const names = Object.keys(spec.cases).filter(name => name.startsWith('00-') || !part ||
    (part === 'workflow' ? !!spec.chains[name] : name.startsWith(part === 'build' ? '14-' : '15-')))
  const expected = Object.fromEntries(names.map(name => [name, mode === 'none' || name.startsWith('00-') ? 1 : 3]))
  const session = { format: 'estack-trials-v1', tool: 'test', agent: 'test', mode, benchmark: spec.id, part,
    expected, trials: {}, verdicts: {} }
  for (const [name, count] of Object.entries(expected)) {
    const runs = arm => Array.from({ length: count }, () => {
      const checks = Object.fromEntries(spec.cases[name].map(id => [id, { pass: true, reason: 'test observation' }]))
      if (spec.chains[name] && arm === 'with') checks['skill-chain'] = { pass: true, reason: 'test trace' }
      return { reply: 'test reply', checks }
    })
    session.trials[name] = { with: runs('with'), without: mode === 'none' ? [] : runs('without') }
  }
  for (const q of questions(fromSession(session))) {
    session.verdicts[q.id] = Object.fromEntries(Object.keys(q.criteria).map(k => [k, { pass: true, reason: 'test verdict' }]))
  }
  return session
}

test('Factory v1 fixes the roster and separates workflow, build and UI', () => {
  const session = factorySession(undefined, 'with-without')
  const data = fromSession(session)
  assert.equal(data.cases.length, 12)
  assert.equal(data.cases.reduce((n,c) => n+c.arms.with.length+c.arms.without.length,0), 68)
  const result = evaluate(data, session)
  assert.deepEqual(result.summary.parts.map(p => p.part), ['workflow','build','ui'])
  assert.deepEqual(result.summary.parts.map(p => p.rate), [1, 1, null])
  assert.deepEqual(evaluate(result.data).summary.parts, result.summary.parts)
  session.trials['00-sandbox-health'].without[0].checks['node-tests-run'].pass = false
  assert.ok(evaluate(fromSession(session), session).summary.parts.every(p => p.rate === null))
  assert.match(data.suite.datasetHash, /^[0-9a-f]{64}$/)
  assert.throws(() => fromSession({ ...session, benchmark: 'other' }))
  assert.throws(() => fromSession({ ...session, part: 'other' }))
  session.expected[name] = 1
  assert.throws(() => fromSession(session))
})

test('workflow requires both handoffs and outcomes, baseline needs outcomes only', () => {
  const session = factorySession('workflow', 'with-without')
  const run = () => evaluate(fromSession(session), session)
  assert.equal(run().summary.exit, 0)
  const trials = session.trials[name].with
  trials[0].checks['skill-chain'].pass = false
  trials[1].checks.acceptance.pass = false
  const { data, summary } = run()
  assert.equal(summary.exit, 1)
  assert.equal(summary.parts[0].pass, 25)
  assert.equal(summary.parts[0].count, 27)
  assert.equal(summary.rows.find(r => r.name === name).with.pass, 2)
  assert.equal(summary.rows.find(r => r.name === name).without.pass, 3)
  assert.equal(summary.score, null)
  assert.deepEqual(evaluate(data).summary, summary)
  const files = render(data, { summary, skills: 'test' })
  assert.match(files['report.html'], /技能串聯與成果/)
  assert.match(files['summary.md'], /25\/27/)
  delete trials[0].checks['skill-chain']
  assert.equal(run().summary.exit, 2)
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
  assert.equal(result.data.cases[1].arms.with[0].score, 8 / 9)
  const html = render(result.data, { summary: result.summary })['report.html']
  assert.match(html, /首頁收藏與本期關注/)
  assert.match(html, /跨專案 Issue 清單與數量/)
  assert.match(html, /依專案、標籤與負責人篩選 Issue/)
  const ui = factorySession('ui')
  const incomplete = evaluate(fromSession(ui), ui)
  assert.equal(incomplete.summary.exit, 2)
  assert.equal(incomplete.summary.parts[0].rate, null)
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
      // Use placeholder evidence here to isolate scoring from screenshot validation.
      if (part === 'ui') for (const t of [...c.arms.with, ...c.arms.without]) t.screens = { desktop: 'x', mobile: 'y' }
      assert.equal(evaluate(data, settings).summary.exit, 1)
      session.trials[name].with[0].checks[check].pass = true
      delete session.trials[name].without[1].checks[check]
      const missing = fromSession(settings)
      assert.equal(missing.cases.find(c => c.name === name).arms.without[1].graders.find(g => g.name === check).passed, null)
      session.trials[name].without[1].checks[check] = { pass: true, reason: 'restored' }
    }
  }
})

test('Git archive separates both websites and repetitions, with no private text, links or build caches', t => {
  const root = mkdtempSync(join(tmpdir(), 'estack-archive-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = join(root, 'results', 'sample')
  const base = join(root, 'benchmarks')
  const session = factorySession(undefined, 'with-without')
  session.trials['14-github-dashboard'].with[0].checks['open-prs'] = { pass: false, reason: 'private observation' }
  const data = fromSession(session)
  for (const c of data.cases.filter(c => c.part === 'build' || c.part === 'ui')) {
    for (const arm of ['with', 'without']) for (const [i, trial] of c.arms[arm].entries()) {
      const site = join(run, 'raw', c.name, arm + '-' + (i + 1), 'site')
      mkdirSync(join(site, 'src'), { recursive: true })
      if (c.part === 'ui') trial.screens = { desktop: 'c2NyZWVu', mobile: 'bW9iaWxl' }
      const dep = c.part === 'build' ? 'next' : 'vite'
      writeFileSync(join(site, 'package.json'), JSON.stringify({ dependencies: { [dep]: 'test' } }))
      writeFileSync(join(site, 'package-lock.json'), '{}')
      writeFileSync(join(site, '.nvmrc'), '24')
      writeFileSync(join(site, 'src', 'main.ts'), arm + i)
      for (const name of ['.env.local', 'test.log', 'review.json', '.npmrc']) writeFileSync(join(site, name), 'private')
      for (const name of ['node_modules', '.git', '.next', 'dist']) mkdirSync(join(site, name))
      symlinkSync(join(site, '.env.local'), join(site, 'leak.ts'))
    }
  }
  const result = report(data, session, run, join(root, 'results'))
  assert.equal(result.summary.exit, 1)
  const out = archive(run, base)
  assert.equal(out, join(base, 'sample'))
  const read = file => readFileSync(join(out, file), 'utf8')
  assert.match(read('summary.md'), /sites\/14-github-dashboard\/with-1/)
  assert.match(read('report.html'), /c2NyZWVu/)
  assert.match(read('report.html'), /open-prs/)
  assert.match(readFileSync(join(run, 'report.html'), 'utf8'), /private observation/)
  for (const file of ['report.html', 'summary.md', 'metadata.json'])
    assert.doesNotMatch(read(file), /private observation|test observation|test reply|test verdict|test trace/)
  assert.deepEqual(readdirSync(out).sort(), ['metadata.json', 'report.html', 'sites', 'summary.md'])
  for (const name of ['14-github-dashboard', '15-profile-site']) {
    assert.equal(readdirSync(join(out, 'sites', name)).length, 6)
    const site = join('sites', name, 'without-3')
    assert.deepEqual(readdirSync(join(out, site)).sort(), ['.nvmrc', 'package-lock.json', 'package.json', 'src'])
    assert.deepEqual(readdirSync(join(out, site, 'src')), ['main.ts'])
    assert.equal(read(join(site, 'src/main.ts')), 'without2')
  }
  assert.throws(() => archive(run, base), /EEXIST/)
  rmSync(join(run, 'raw', '15-profile-site', 'with-1', 'site', 'package-lock.json'))
  const other = join(root, 'other')
  assert.throws(() => archive(run, other), /lockfile/)
  assert.ok(!existsSync(join(other, 'sample')))
  assert.ok(existsSync(join(out, 'summary.md')))
})
