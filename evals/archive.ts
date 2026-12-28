// Export a reviewed, completed local run for Git. Never execute generated site code.
import { siteFramework } from './case-catalog.ts'
import { normalizeArchive } from './compat.ts'
import { runCli } from './cli.ts'
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import type { Summary } from './scoring.ts'
import { evaluate, render } from './report.ts'

function read(path: string) {
  if (!lstatSync(path).isFile()) throw Error('封存來源必須是一般檔案 ' + path)
  return JSON.parse(readFileSync(path, 'utf8'))
}

// Legacy results have no saved plan. Their original summary still records the full selection.
function selection(summary: Summary) {
  return JSON.stringify({
    rows: summary.rows.map(r => [r.name, r.part, r.with?.count, r.without?.count]),
    parts: summary.parts.map(p => [p.part, p.pass, p.count]), exit: summary.exit
  })
}

const locks = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']
const rootExclusions = new Set(['dist', 'out', 'build', 'coverage', 'raw', 'review.json'])
const config = /^\.(?:nvmrc|node-version|postcssrc(?:\.(?:json|ya?ml|[cm]?js))?)$/
const generated = /^(?:node_modules|__pycache__|\.git|\.gitignore|\.next|\.vite|\.turbo|\.vercel|next-env\.d\.ts)$/i
const privateFile = /^(?:\.|.*\.(?:log|tsbuildinfo|pem|key|p12|pfx)$)/i

function copySite(run: string, dest: string, name: string, trial: string, omitted: string[]) {
  let src = run
  for (const component of ['raw', name, trial, 'site']) {
    src = join(src, component)
    const entry = lstatSync(src, { throwIfNoEntry: false })
    if (!entry) return false
    if (!entry.isDirectory()) throw Error('網站路徑必須是一般目錄 ' + src)
  }
  cpSync(src, dest, {
    recursive: true, force: false, errorOnExist: true,
    filter(path) {
      if (path === src) return true
      const file = basename(path)
      const local = relative(src, path)
      if (generated.test(file) || rootExclusions.has(local.toLowerCase())) return false
      const entry = lstatSync(path)
      if (entry.isFile() && config.test(local)) return true
      if (entry.isDirectory() && file === '.well-known') return true
      if ((entry.isFile() || entry.isDirectory()) && !privateFile.test(file)) return true
      omitted.push(join(name, trial, local))
      return false
    }
  })
  return true
}

export function archive(run: string, base = join(import.meta.dirname, 'benchmarks')) {
  const id = basename(resolve(run))
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id)) throw Error('無效的執行目錄名稱')
  let data: Parameters<typeof render>[0] = read(join(run, 'results.json'))
  const meta: Parameters<typeof render>[1] = read(join(run, 'metadata.json'))
  normalizeArchive(meta, data)
  if (meta.source !== 'live' || meta.summary.exit === 2 || data.partial)
    throw Error('只收錄已完成評分的本機實測')
  if (data.suite.benchmark !== undefined || data.suite.expected) {
    // Check the saved plan before publishing and normalize legacy Workflow scores.
    data.context = { previous: meta.previous ?? null, ...data.context, comparison: meta.comparison }
    const replay = evaluate(data)
    if (replay.summary.exit === 2 || selection(meta.summary) !== selection(replay.summary))
      throw Error('封存的評測資料不完整或與原摘要不符')
    data = replay.data
    meta.summary = replay.summary
    meta.comparison = data.context?.comparison
  }
  delete meta.evidenceKeys
  const dir = join(base, id)
  mkdirSync(base, { recursive: true })
  mkdirSync(dir) // A repeated export must never replace a saved run.
  try {
    const projects: string[] = []
    const omitted: string[] = []
    for (const c of data.cases) {
      for (const arm of ['with', 'without'] as const) {
        for (const [i, trial] of (c.arms[arm] ?? []).entries()) {
          // All free-form observations, replies and traces belong in the private report.
          delete trial.traceId
          delete trial.logSha256
          delete trial.reply
          delete trial.designReview
          delete trial.error
          if (trial.chain) trial.chain.reason = trial.chain.pass ? '通過' : '未通過'
          for (const g of trial.graders) {
            delete g.evidence
            g.explanation = g.passed == null ? '未觀測' : g.passed ? '通過' : '未通過'
          }
          const dep = siteFramework.get(c.name)
          if (!dep) continue
          const key = arm + '-' + (i + 1)
          const path = 'sites/' + c.name + '/' + key
          const dest = join(dir, path)
          const built = trial.passed || trial.graders.some(g => /^(next|vite)-build$/.test(g.name) && g.passed)
          if (copySite(run, dest, c.name, key, omitted)) {
            if (built) {
              const pkg = read(join(dest, 'package.json'))
              if (!(pkg.dependencies?.[dep] || pkg.devDependencies?.[dep]) ||
                  !locks.some(file => existsSync(join(dest, file)))) throw Error('缺少 ' + dep + ' 或 lockfile ' + path)
            }
            projects.push('- [' + c.name + ' · ' + key + '](' + path + '/)')
          } else if (built) {
            throw Error('缺少已建置的網站原始碼 ' + path)
          } else {
            projects.push('- ' + c.name + ' · ' + key + '（無網站產出）')
          }
        }
      }
    }
    const files = render(data, meta)
    const routing = data.cases.some(c => c.routing)
    if (projects.length) files['summary.md'] += '\n## 網站原始碼\n\n' + projects.join('\n') + '\n'
    if (omitted.length) {
      // Filenames can themselves be private. Only show them to the local operator.
      console.warn('封存時略過的網站檔案或目錄 ' + JSON.stringify(omitted))
      files['summary.md'] += '\n另有 ' + omitted.length + ' 個檔案或目錄未收錄。請核對本機封存警告與建置所需檔案。\n'
    }
    // Routing answers are only marker text. The counts are worth keeping, the full page is not.
    if (!routing) writeFileSync(join(dir, 'report.html'), files['report.html'])
    writeFileSync(join(dir, 'summary.md'), files['summary.md'])
    writeFileSync(join(dir, 'metadata.json'), JSON.stringify(meta, null, 2) + '\n')
    return dir
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

runCli(import.meta, () => {
  if (process.argv.length !== 3) throw Error('node evals/archive.ts RUN')
  console.log(archive(process.argv[2]))
})
