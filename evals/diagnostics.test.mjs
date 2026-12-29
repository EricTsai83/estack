import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { routingCases, routingMarkers } from './diagnostics.ts'
import { evaluate, fromSession, report } from './report.ts'
import { writeEvents } from './test-events.mjs'
import { extraRequests } from './requests.ts'
import { archive } from './archive.ts'
import { appendFileSync, cpSync } from 'node:fs'

// Synthetic host events only. No live discovery claims.
const plan = routingCases()
const { markers, markerHash } = routingMarkers()
const visible = markers.map(m => 'estack:' + m.name)
function fixture(t, target, runs = 1) {
  const dir = mkdtempSync(join(tmpdir(), 'estack-diagnostic-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const session = { format: 'estack-trials-v1', tool: 'fixture', toolVersion: '1', agent: 'test', mode: 'none',
    startedAt: new Date().toISOString(), diagnostic: 'routing', routingTarget: target, expected: {}, trials: {}, verdicts: {} }
  function capture(name, { loaded, prompt, reply, index = 1, id = name + index, start, end, edit, log } = {}) {
    const item = plan.get(name)
    loaded ??= item.group === 'negative' ? [] : ['estack:' + item.skill]
    reply ??= item.group === 'negative' ? 'ordinary reply' : 'LOADED-' + item.skill
    const events = [
      { type: 'start', id, prompt: prompt ?? item.prompt, visible, markerHash, ...start },
      ...loaded.map(skill => ({ type: 'load', id, skill })),
      { type: 'complete', id, reply, count: 2 + loaded.length, ...end }
    ]
    edit?.(events)
    const file = writeEvents(dir, name, index, events, log)
    session.trials[name].with[index - 1] = { traceId: id, reply, checks: {} }
    return file
  }
  for (const name of routingCases(target).keys()) {
    session.expected[name] = runs
    session.trials[name] = { with: [] }
    for (let index = 1; index <= runs; index++) capture(name, { index })
  }
  function grade(options) {
    if (options) capture(target, options)
    return evaluate(fromSession(session, dir), session).summary.exit
  }
  return { dir, session, capture, grade }
}

test('every skill has bilingual paraphrases, a name, a bare ID and a nearby negative', () => {
  assert.equal(new Set([...plan.values()].map(t => t.prompt)).size, plan.size)
  for (const { name, markedSkill, displayName } of markers) {
    const [header, body] = markedSkill.split('\n---\n')
    assert.equal(body.trim(), 'Reply with exactly LOADED-' + name + ' and stop.')
    const subset = routingCases(name)
    assert.equal(subset.get('routing-name-' + name).prompt, displayName)
    assert.ok([...subset.values()].some(item => item.prompt === name))
    for (const group of ['en', 'zh', 'name', 'negative']) {
      const item = subset.get('routing-' + group + '-' + name)
      assert.equal(item.skill, name)
      assert.equal(item.group, group)
      assert.doesNotMatch(item.prompt, /(?:^|[^a-zA-Z0-9])[/$][a-zA-Z]|LOADED-/)
    }
    const words = text => text.toLowerCase().match(/[a-z]+/g)
    const en = words(subset.get('routing-en-' + name).prompt)
    for (let i = 4; i <= en.length; i++)
      assert.ok(!words(header).join(' ').includes(en.slice(i - 4, i).join(' ')), name)
  }
  assert.throws(() => routingCases('unknown'))
})

test('explicit activation must agree across the skill header and Codex policy', t => {
  const dir = mkdtempSync(join(tmpdir(), 'estack-policy-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  cpSync(join(import.meta.dirname, '../skills'), dir, { recursive: true })
  assert.match(readFileSync(join(dir, 'to-html/agents/openai.yaml'), 'utf8'), /allow_implicit_invocation: false/)
  assert.doesNotThrow(() => routingMarkers(dir))
  appendFileSync(join(dir, 'explain/agents/openai.yaml'), '\npolicy:\n  allow_implicit_invocation: false\n')
  assert.throws(() => routingMarkers(dir), /explain/)
})

test('nearby negatives add coverage in the other language', () => {
  for (const skill of Object.keys(extraRequests)) {
    const negatives = [...routingCases(skill).values()].filter(c => c.group === 'negative')
    assert.ok(negatives.some(c => /[一-鿿]/.test(c.prompt)), skill)
    assert.ok(negatives.some(c => !/[一-鿿]/.test(c.prompt)), skill)
  }
})

test('CLI entry points still run through a symlink', t => {
  const name = 'routing-name-eval'
  const { dir, session } = fixture(t, name)
  const entry = join(dir, 'report.ts')
  symlinkSync(join(import.meta.dirname, 'report.ts'), entry)
  const file = join(dir, 'review.json')
  writeFileSync(file, JSON.stringify(session))
  const output = execFileSync(process.execPath, [entry, file, '--out', dir], { encoding: 'utf8' })
  assert.equal(output.trim(), dir)
  assert.equal(JSON.parse(readFileSync(join(dir, 'metadata.json'))).summary.exit, 0)
})

test('bare Eval, eval and mixed-language requests require exact submitted text', t => {
  for (const [variant, text] of [['name', 'Eval'], ['id', 'eval'], ['zh-mixed', '幫我跑一次 Eval'], ['en-short', 'run the eval']]) {
    const name = 'routing-' + variant + '-eval'
    assert.equal(plan.get(name).prompt, text)
    const { grade } = fixture(t, name)
    assert.equal(grade(), 0)
    for (const prompt of ['/eval', '$eval', 'Use the eval skill', '']) assert.equal(grade({ prompt }), 2)
  }
})

test('missing, reused, inconsistent and truncated evidence cannot earn a score', t => {
  const name = 'routing-zh-explain'
  const { grade, session, capture, dir } = fixture(t, name, 3)
  assert.equal(grade(), 0)
  assert.equal(grade({ id: name + '2' }), 2)
  assert.equal(grade({ start: { visible: ['explain'] } }), 2)
  assert.equal(grade({ start: { visible: [...visible, 'extra'] } }), 2)
  assert.equal(grade({ start: { markerHash: 'wrong' } }), 2)
  assert.equal(grade({ end: { reply: 'different' } }), 2)
  assert.equal(grade({ edit: events => events.pop() }), 2)
  assert.equal(grade({ edit: events => events.splice(1, 1) }), 2)
  assert.equal(grade({ log: 'x' }), 2)
  assert.ok(evaluate(fromSession(session, dir), session).summary.issues.some(s => s.includes('host.log')))
  assert.equal(grade({ reply: 'wrong' }), 2)
  assert.equal(grade({ reply: '```text\nLOADED-explain\nextra\n```' }), 2)
  for (const reply of ['"LOADED-explain"', '`LOADED-explain`', '**LOADED-explain**.', 'LOADED-explain。', ' 「LOADED-explain！」 ', '“LOADED-explain”', '"LOADED-explain."',
    '（LOADED-explain）', '> LOADED-explain', '```text\nLOADED-explain\n```'])
    assert.equal(grade({ reply }), 0)
  const raw = join(dirname(capture(name)), 'host.log')
  writeFileSync(raw, 'changed')
  assert.equal(grade(), 2)
  rmSync(raw)
  assert.equal(grade(), 2)
  for (const loaded of [[], ['eval']]) assert.equal(grade({ loaded }), 2)
  assert.equal(grade({ loaded: [], reply: 'ordinary reply' }), 1)
  assert.equal(grade({ loaded: ['eval'], reply: 'LOADED-eval' }), 1)
  assert.equal(grade({ loaded: ['explain', 'ship'] }), 1)
  const file = capture(name)
  writeFileSync(file, '{')
  assert.equal(grade(), 2)
  rmSync(file)
  session.trials[name].with[0].trace = { prompt: plan.get(name).prompt, loaded: ['explain'] }
  assert.equal(grade(), 2)
})

test('host logs bind a whole trial ID even across read boundaries', t => {
  const { grade } = fixture(t, 'routing-name-eval')
  const id = 'trial-1'
  for (const other of ['trial-10', 'other-trial-1', 'trial-1:copy', 'trial-1.extra'])
    assert.equal(grade({ id, log: JSON.stringify({ trial_id: other }) }), 2)
  for (const offset of [0, 1, 3, id.length, id.length + 1]) {
    const prefix = ' '.repeat(65536 - offset)
    assert.equal(grade({ id, log: prefix + id + '0' }), 2)
    assert.equal(grade({ id, log: prefix + 'x' + id }), 2)
    assert.equal(grade({ id, log: prefix + id + '\n' }), 0)
  }
  assert.equal(grade({ id, log: 'trial_id=' + id }), 0)
})

test('all copies of reused trials are ungraded, including on report replay', t => {
  const name = 'routing-name-eval'
  const { dir, session, capture } = fixture(t, name, 3)
  for (let index = 1; index <= 3; index++) capture(name, { id: 'same-trial', index })
  const saved = report(fromSession(session, dir), { review: session, base: dir })
  assert.equal(saved.summary.exit, 2)
  assert.equal(saved.summary.rows[0].with, null)
  assert.equal(saved.summary.rows[0].ok, null)
  const data = JSON.parse(readFileSync(join(saved.dir, 'results.json')))
  assert.ok(data.cases[0].arms.with.every(t => t.passed === null && t.score === null))
  assert.equal(data.partial, false)
  assert.deepEqual(evaluate(data).summary, saved.summary)
  for (const file of ['summary.md', 'report.html']) {
    const output = readFileSync(join(saved.dir, file), 'utf8')
    assert.match(output, /直接輸入名稱.{0,15}資料不完整/)
    assert.doesNotMatch(output.replace(/<style>[\s\S]*?<\/style>/g, ''), /3 \/ 3|100%|執行中斷/)
  }
})

test('different IDs pointing to the same log cannot pass as independent evidence', t => {
  const name = 'routing-name-eval'
  const { dir, session, capture } = fixture(t, name, 3)
  const log = '["first","second"]'
  capture(name, { index: 1, id: 'first', log })
  capture(name, { index: 2, id: 'second', log })
  const { data, summary } = evaluate(fromSession(session, dir), session)
  assert.equal(summary.exit, 2)
  assert.deepEqual(data.cases[0].arms.with.map(t => t.score), [null, null, 1])
  assert.ok(summary.issues.some(s => s.includes('重複使用主機紀錄')))
})

test('host evidence rejects linked parent directories and event files', t => {
  const name = 'routing-name-eval'
  const paths = ['raw', join('raw', name), join('raw', name, 'with-1')]
  paths.push(join(paths.at(-1), 'events.jsonl'))
  for (const relative of paths) {
    const { dir, grade } = fixture(t, name)
    const path = join(dir, relative)
    const target = join(dir, 'detached')
    renameSync(path, target)
    symlinkSync(target, path)
    assert.equal(grade(), 2, relative)
  }
})

test('linked logs invalidate their originals without reading external targets', t => {
  const { dir, session, capture } = fixture(t, 'eval')
  const a = 'routing-name-eval', b = 'routing-id-eval'
  const log = '["first","second"]'
  const original = join(dirname(capture(a, { id: 'first', log })), 'host.log')
  const link = join(dirname(capture(b, { id: 'second', log })), 'host.log')
  const grade = () => evaluate(fromSession(session, dir), session)
  rmSync(link)
  symlinkSync(original, link)
  const result = grade()
  assert.equal(result.summary.exit, 2)
  for (const name of [a, b]) assert.equal(result.summary.rows.find(r => r.name === name).with, null)
  assert.deepEqual(evaluate(result.data).summary, result.summary)
  rmSync(link)
  const external = join(dir, 'outside.log')
  writeFileSync(external, log)
  symlinkSync(external, link)
  const outside = grade()
  assert.equal(outside.summary.exit, 2)
  assert.equal(outside.summary.rows.find(r => r.name === a).with.score, 1)
  assert.equal(outside.data.cases.find(c => c.name === b).arms.with[0].logSha256, undefined)
})

test('a damaged event stream cannot hide a reused log across Eval and eval', t => {
  const { session, dir, capture } = fixture(t, 'eval')
  const first = 'routing-name-eval', second = 'routing-id-eval'
  const log = '["first","second"]'
  capture(first, { id: 'first', log })
  for (const invalid of [
    { edit: events => events.pop() }, { start: { logSha256: 'wrong' } },
    { reply: '' }, { id: 'missing-from-log' }, { id: '' }
  ]) {
    capture(second, { id: 'second', log, ...invalid })
    const { data, summary } = evaluate(fromSession(session, dir), session)
    assert.equal(summary.exit, 2)
    for (const name of [first, second]) {
      assert.equal(summary.rows.find(r => r.name === name).with, null)
      assert.equal(data.cases.find(c => c.name === name).arms.with[0].passed, null)
    }
    assert.ok(summary.issues.some(s => s.includes('重複使用主機紀錄')))
    assert.deepEqual(evaluate(data).summary, summary)
  }
})

test('negative controls require complete evidence of no activation', t => {
  for (const id of ['routing-negative-eval', 'routing-negative-near-eval']) {
    const { grade } = fixture(t, id)
    assert.equal(grade(), 0)
    assert.equal(grade({ loaded: ['eval'] }), 1)
    assert.equal(grade({ reply: 'LOADED-eval' }), 2)
    assert.equal(grade({ reply: '' }), 2)
    assert.equal(grade({ end: { count: 3 } }), 2)
  }
})

test('a full run cannot omit a skill, shorten one repetition or change mode', t => {
  const { session, grade } = fixture(t, undefined, 3)
  assert.equal(grade(), 0)
  assert.throws(() => fromSession({ ...session, mode: 'with-without' }))
  assert.throws(() => fromSession({ ...session, diagnostic: 'workflows' }), /未知的診斷類型/)
  session.expected['routing-name-eval'] = 1
  assert.throws(() => fromSession(session), /執行次數/)
  delete session.expected['routing-name-eval']
  assert.throws(() => fromSession(session), /包含未選取的案例/)
  delete session.trials['routing-name-eval']
  assert.throws(() => fromSession(session), /案例清單/)
})

test('reports use trials for every rate and can replay saved results without the checkout plan', t => {
  const { session, dir, capture } = fixture(t, 'eval', 3)
  capture('routing-name-eval', { loaded: [], reply: 'ordinary reply' })
  const saved = report(fromSession(session, dir), { review: session, base: dir })
  assert.equal(saved.summary.exit, 1)
  assert.ok(Math.abs(saved.summary.score - 23 / 24) < 1e-10)
  assert.deepEqual(saved.summary.parts, [])
  for (const file of ['summary.md', 'report.html']) {
    const output = readFileSync(join(saved.dir, file), 'utf8')
    assert.match(output, /直接輸入名稱.{0,15}2 \/ 3/)
    assert.match(output, /避免誤觸.{0,15}6 \/ 6/)
    assert.match(output, /繁中請求.{0,15}6 \/ 6/)
    assert.match(output, /英文請求.{0,15}6 \/ 6/)
    assert.doesNotMatch(output, /無法判斷使用技能/)
  }
  const duplicate = report(fromSession(session, dir), { review: session, base: dir })
  assert.equal(JSON.parse(readFileSync(join(duplicate.dir, 'metadata.json'))).previous, null)
  const results = JSON.parse(readFileSync(join(saved.dir, 'results.json')))
  assert.equal(evaluate(results).summary.score, saved.summary.score)
  assert.equal(results.cases.find(c => c.name === 'routing-name-eval').promptMarkdown, 'Eval')
  const exported = archive(saved.dir, join(dir, 'benchmarks'))
  assert.deepEqual(readdirSync(exported).sort(), ['metadata.json', 'summary.md'])
  assert.match(readFileSync(join(exported, 'summary.md'), 'utf8'), /直接輸入名稱.{0,15}2 \/ 3/)
  assert.doesNotMatch(readFileSync(join(exported, 'summary.md'), 'utf8'), /ordinary reply/)
  results.cases = results.cases.filter(c => c.name !== 'routing-name-eval')
  assert.equal(evaluate(results).summary.exit, 2)
})

test('a routing stop must match the recorded limit, not an inferred or partial result', t => {
  const target = 'routing-en-eval'
  const { session, capture, grade } = fixture(t, target)
  capture(target, { edit: events => { events[2] = { type: 'stop', id: events[0].id, reason: 'max_turns', count: 3 } } })
  const trial = session.trials[target].with[0]
  trial.stopReason = 'max_turns'
  assert.equal(grade(), 2)
  delete trial.reply
  assert.equal(grade(), 1)
  trial.stopReason = 'timeout'
  assert.equal(grade(), 2)
  delete trial.stopReason
  assert.equal(grade(), 2)
})

test('routing with an unexpected control arm hides all group rates and excludes stray trials', t => {
  const { session, dir } = fixture(t, 'routing-en-eval')
  const data = fromSession(session, dir)
  data.cases[0].arms.without = [{ graders: [], passed: false, score: 0 }]
  const run = report(data, { review: session, base: dir })
  assert.equal(run.summary.exit, 2)
  const summary = readFileSync(join(run.dir, 'summary.md'), 'utf8')
  assert.match(summary, /英文請求.{0,15}資料不完整/)
  assert.match(summary, /1 次執行/)
})

test('a shortened routing plan cannot inflate the remaining group rates', t => {
  const { session, dir, capture } = fixture(t, 'eval')
  capture('routing-zh-eval', { loaded: [], reply: 'ordinary reply' })
  const saved = report(fromSession(session, dir), { review: session, base: dir })
  const results = JSON.parse(readFileSync(join(saved.dir, 'results.json')))
  assert.match(readFileSync(join(saved.dir, 'summary.md'), 'utf8'), /繁中請求.{0,15}1 \/ 2/)
  results.cases = results.cases.filter(c => c.name !== 'routing-zh-eval')
  const replay = report(results, { base: dir })
  assert.equal(replay.summary.exit, 2)
  for (const file of ['report.html', 'summary.md']) {
    const output = readFileSync(join(replay.dir, file), 'utf8')
    assert.match(output, /繁中請求.{0,15}資料不完整/)
    assert.doesNotMatch(output, /繁中請求.{0,15}1 \/ 1/)
  }
})
