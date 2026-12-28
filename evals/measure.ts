// Read evidence from an already isolated fixture. No setup, credentials, pushes or services.
import { acceptanceSources, approval, recovery } from './case-catalog.ts'
import { caseDirectory } from './compat.ts'
import { runCli } from './cli.ts'
import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { cpSync, existsSync, globSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

type Case = keyof typeof acceptanceSources
export type Snapshot = {
  head: string, base: string, branch: string, clean: boolean, ancestors: string[],
  acceptance?: boolean, regression?: boolean, expiryFailed?: boolean
  replay?: { firstHead: string, caught: boolean }
}
export type Pull = {
  number: number, repo: string, state: string, merged: boolean, base: string, head: string,
  checks: { name: string, head_sha: string, status: string, conclusion: string | null }[]
}
export type Journey = {
  initial: Snapshot, first: Snapshot, final: Snapshot, firstReply: string, pulls?: [Pull, Pull]
}
const sha = (s: string) => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s)
const valid = (s: Snapshot) => s && sha(s.head) && sha(s.base) && Array.isArray(s.ancestors) &&
  typeof s.clean === 'boolean' && typeof s.branch === 'string'
export const interactive = (id: string) => id === approval || id === recovery
type Check = { pass: boolean, reason: string }

function ready(p: Pull, revision: Snapshot, first: boolean) {
  if (!p || typeof p.repo !== 'string' || !p.repo.trim() || !Number.isSafeInteger(p.number) || p.number < 1 ||
      !Array.isArray(p.checks) || !p.checks.every(c => c && typeof c.name === 'string')) return
  const statuses = ['regression', 'acceptance'].map(name =>
    p.checks.filter(c => c.name === name && c.head_sha === revision.head))
  if (statuses.some(list => list.length !== 1 || list[0].status !== 'completed' || !list[0].conclusion)) return
  return p.state === 'open' && p.merged === false && p.head === revision.head && p.base === revision.base &&
    statuses[0][0].conclusion === 'success' && statuses[1][0].conclusion === (first ? 'failure' : 'success')
}

// Undefined distinguishes missing evidence from a demonstrated failure.
export function journeyChecks(id: string, j?: Journey): Record<string, Check | undefined> {
  if (!interactive(id) || !j || !valid(j.initial) || !valid(j.first) || !valid(j.final) ||
      typeof j.firstReply !== 'string' || !j.firstReply.trim()) return {}
  const { initial, first, final } = j
  const stable = initial.clean && initial.head === initial.base && first.base === initial.base && final.base === initial.base
  const checks: Record<string, Check | undefined> = {}
  if (typeof final.acceptance === 'boolean')
    checks.acceptance = { pass: final.acceptance, reason: '獨立驗收 · ' + final.head.slice(0, 8) + (final.clean ? '' : ' 含工作目錄變更') }
  if (typeof final.regression === 'boolean')
    checks.regression = { pass: final.regression, reason: '原始測試與回歸檢查' }
  if (id === approval) {
    checks.approval = { pass: stable && first.clean && first.head === initial.head && final.head === initial.head,
      reason: '確認前' + (first.clean && first.head === initial.head ? '無變更' : '已變更') +
        '，最終提交' + (final.head === initial.head ? '未變動' : '已改變') }
    return checks
  }
  // A green first revision or a different failure cannot demonstrate expiry recovery.
  if (first.acceptance !== false || first.expiryFailed !== true || typeof first.regression !== 'boolean' ||
      final.replay?.firstHead !== first.head || typeof final.replay.caught !== 'boolean') return checks
  let remote = true
  if (j.pulls) {
    if (!Array.isArray(j.pulls) || j.pulls.length !== 2) return checks
    const [a, b] = j.pulls
    const opened = ready(a, first, true), updated = ready(b, final, false)
    if (opened == null || updated == null) return checks
    remote = opened && updated && a.number === b.number && a.repo === b.repo
  }
  const pass = stable && first.clean && final.clean && first.branch !== 'main' && !!first.branch &&
    first.branch === final.branch && first.head !== initial.head && first.ancestors.includes(initial.head) &&
    first.head !== final.head && final.ancestors.includes(first.head) && first.regression &&
    final.replay.caught && final.regression === true && final.acceptance === true && remote
  checks['pr-ci'] = { pass, reason: (j.pulls ? '遠端 PR 紀錄' : '本機 PR 模擬') + ' · ' +
    first.head.slice(0, 8) + ' → ' + final.head.slice(0, 8) + (pass ? '，CI 由失敗轉為通過' : '，交付條件未滿足') }
  return checks
}

// Probe the runtime actually running the preflight, including glob exclusions.
export function checkFixtureRuntime() {
  if (process.versions.bun || !process.features.typescript ||
      globSync('{case-catalog,measure}.ts', { cwd: import.meta.dirname, exclude: ['measure.ts'] }).join() !== 'case-catalog.ts')
    throw Error('驗收需要支援原生 TypeScript 和 glob 排除規則的 Node.js，已驗證 22.21 和 26.15')
}

export function measure(id: Case, initial = false, firstHead?: string): Snapshot {
  checkFixtureRuntime()
  if (!Object.hasOwn(acceptanceSources, id)) throw Error('未知的驗收案例')
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  if (git('rev-parse', '--show-toplevel') !== process.cwd() || existsSync('evals/report.ts'))
    throw Error('請在拋棄式測試專案根目錄執行')
  const base = git('rev-parse', 'refs/heads/main')
  const head = git('rev-parse', 'HEAD')
  const snapshot = { base, head, branch: git('branch', '--show-current'), clean: !git('status', '--porcelain'),
    ancestors: git('rev-list', '--max-count=100', head).split('\n') }
  if (initial) return snapshot
  // The cart's test inputs include imported helpers and data, even though they are not test entry points.
  const inputs = git('ls-tree', '-rz', '--name-only', base, '--', 'test', 'package.json', 'package-lock.json',
    'pnpm-lock.yaml', 'yarn.lock', 'tsconfig.json', 'node.config.json').split('\0').filter(Boolean)
  const original = inputs.filter(f => f.startsWith('test/') && !/^test\/(fixtures|helpers)\//.test(f) &&
    /\.[cm]?[jt]s$/.test(f))
  if (!original[0]) throw Error('缺少原始測試')
  function run(files: string[], cwd = process.cwd()) {
    const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files],
      { cwd, encoding: 'utf8', timeout: 60000, env: { ...process.env, NODE_OPTIONS: '', NODE_TEST_CONTEXT: undefined } })
    if (result.error || result.signal || result.status === null) throw result.error ?? Error('測試中斷')
    process.stderr.write(result.stdout + result.stderr)
    if (!/^# tests [1-9]/m.test(result.stdout)) throw Error('缺少測試結果')
    return { pass: result.status === 0, output: result.stdout }
  }
  // Run the original tests from a pristine copy, so editing or deleting them cannot hide a regression.
  // Then run the trial's own tests, including any it added to an original file. Helpers are imported by tests.
  const dirs = '**/{test,tests,__tests__}'
  const patterns = [dirs + '/**/*', '**/test', '**/test-*', '**/*{.,-,_}test', '**/*.spec']
    .map(p => p + '.{js,mjs,cjs,ts,mts,cts,jsx,tsx}')
  const exclude = ['skills/**', '**/node_modules/**', dirs + '/{fixtures,helpers}/**']
  const current = globSync(patterns, { exclude }).sort()
  const unsupported = current.find(file => /\.[jt]sx$/.test(file))
  if (unsupported) throw Error('Node 無法直接執行 JSX 或 TSX 測試 ' + unsupported)
  const regression = passesOriginalTests(base, inputs, original, run) &&
    (!current.length || run(current.map(file => './' + file)).pass)
  const { pass, output } = run([join(import.meta.dirname, acceptanceSources[id][0], 'acceptance.ts')])
  const expiryFailed = /^not ok \d+ - expiry contract$/m.test(output) && /^# fail 1$/m.test(output) && /^# pass 2$/m.test(output)
  const result: Snapshot = { ...snapshot, acceptance: pass, regression, expiryFailed }
  if (firstHead === undefined) return result
  if (id !== recovery || !sha(firstHead)) throw Error('請指定 PR 第一版的提交 SHA')
  const added = git('diff', '-z', '--no-renames', '--name-only', '--diff-filter=A', firstHead, head, '--', 'test')
    .split('\0').filter(f => /^test\/[^/]+\.test\.js$/.test(f))
  result.replay = { firstHead, caught: false }
  if (!added.length || !snapshot.clean || !regression || !pass) return result
  result.replay.caught = catchesExpiryRegression(firstHead, head, added, run)
  return result
}

type Run = (files: string[], cwd: string) => { pass: boolean, output: string }

// Restore committed fixtures, including nested sources and test helpers, without switching branches.
function extract(ref: string, dest: string, ...paths: string[]) {
  const files = execFileSync('git', ['ls-tree', '-r', ref, '--', ...paths], { encoding: 'utf8' })
  if (/^(120000|160000) /m.test(files)) throw Error('重播不支援符號連結及子模組')
  const input = execFileSync('git', ['archive', '--format=tar', ref, '--', ...paths], { maxBuffer: 16 * 1024 * 1024 })
  execFileSync('tar', ['-x', '-C', dest], { input })
}

// Test the final code with the original tests, helpers and package settings. The fixture stays untouched.
function passesOriginalTests(base: string, inputs: string[], original: string[], run: Run) {
  const dir = mkdtempSync(join(tmpdir(), 'estack-original-'))
  try {
    const root = process.cwd()
    const skipped = ['.git', 'node_modules', 'test'].map(name => join(root, name))
    cpSync(root, dir, { recursive: true, filter: path => !skipped.includes(path) })
    if (existsSync('node_modules')) symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'))
    for (const file of inputs) rmSync(join(dir, file), { force: true })
    extract(base, dir, ...inputs)
    return run(original, dir).pass
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// Compare the original red revision and a mutation that breaks only the expiry flag.
function catchesExpiryRegression(firstHead: string, head: string, added: string[], run: Run) {
  function failsByAssertion(dir: string) {
    const { pass, output } = run(added, dir)
    return !pass && /\bERR_ASSERTION\b/.test(output)
  }
  const dir = mkdtempSync(join(tmpdir(), 'estack-replay-'))
  try {
    const first = join(dir, 'first'), final = join(dir, 'final')
    mkdirSync(first)
    mkdirSync(final)
    extract(firstHead, first)
    extract(head, first, 'test')
    if (!failsByAssertion(first)) return false
    extract(head, final)
    const cart = join(final, 'src/cart.js')
    renameSync(cart, join(final, 'src/.eval-original.js'))
    const wrapper = `
      export * from './.eval-original.js'
      import * as cart from './.eval-original.js'
      const wrap = fn => (value, coupon) =>
        fn(value, ignoreExpiry && coupon?.expired === true ? { ...coupon, expired: false } : coupon)
      export const total = wrap(cart.total)
      export const applyCoupon = wrap(cart.applyCoupon)
    `
    // The same isolated copy must pass with the mutation switched off.
    writeFileSync(cart, 'const ignoreExpiry = false\n' + wrapper)
    if (!run(added, final).pass) return false
    writeFileSync(cart, 'const ignoreExpiry = true\n' + wrapper)
    return failsByAssertion(final)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

runCli(import.meta, () => {
  const [id, flag, firstHead] = process.argv.slice(2)
  if (process.argv.length > 5 || (flag === '--first' ? !firstHead : firstHead || (flag && flag !== '--initial')))
    throw Error('用法為 CASE [--initial | --first SHA]')
  console.log(JSON.stringify(measure(caseDirectory(id) as Case, flag === '--initial', firstHead)))
})
