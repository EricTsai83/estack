// Export a reviewed, completed local run for Git. Never execute generated site code.
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render } from './report.ts'

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const siteCases = new Set(['14-github-dashboard', '15-profile-site'])
const locks = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']
const excluded = /^(?:\.|node_modules$|dist$|out$|build$|coverage$|raw$|review\.json$|next-env\.d\.ts$|.*\.(?:log|tsbuildinfo|pem|key|p12|pfx)$)/i

function copySite(run: string, dest: string, name: string, trial: string) {
  let src = run
  for (const component of ['raw', name, trial, 'site']) {
    src = join(src, component)
    if (!existsSync(src)) return false
    if (!lstatSync(src).isDirectory()) throw Error('網站路徑必須是一般目錄 ' + src)
  }
  cpSync(src, dest, {
    recursive: true, force: false, errorOnExist: true,
    filter(path) {
      if (path === src) return true
      const entry = lstatSync(path)
      if (basename(path) === '.nvmrc') return entry.isFile()
      return (entry.isFile() || entry.isDirectory()) && !excluded.test(basename(path))
    }
  })
  return true
}

export function archive(run: string, base = join(import.meta.dirname, 'benchmarks')) {
  const id = basename(resolve(run))
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id)) throw Error('無效的執行目錄名稱')
  const data: Parameters<typeof render>[0] = read(join(run, 'results.json'))
  const meta: Parameters<typeof render>[1] = read(join(run, 'metadata.json'))
  if (!meta.skills || meta.summary.exit === 2 || data.partial)
    throw Error('只收錄已完成評分的本機實測')
  const dir = join(base, id)
  mkdirSync(base, { recursive: true })
  mkdirSync(dir) // A repeated export must never replace a saved run.
  try {
    const projects: string[] = []
    for (const c of data.cases) {
      for (const arm of ['with', 'without'] as const) {
        for (const [i, trial] of (c.arms[arm] ?? []).entries()) {
          // All free-form observations, replies and traces belong in the private report.
          delete trial.reply
          delete trial.error
          if (trial.chain) trial.chain.reason = trial.chain.pass ? '通過' : '未通過'
          for (const g of trial.graders) {
            delete g.evidence
            g.explanation = g.passed == null ? '未觀測' : g.passed ? '通過' : '未通過'
          }
          if (!siteCases.has(c.name)) continue
          const key = arm + '-' + (i + 1)
          const path = 'sites/' + c.name + '/' + key
          const dest = join(dir, path)
          const built = trial.passed || trial.graders.some(g => /^(next|vite)-build$/.test(g.name) && g.passed)
          if (copySite(run, dest, c.name, key)) {
            if (built) {
              const pkg = read(join(dest, 'package.json'))
              const dep = c.name === '14-github-dashboard' ? 'next' : 'vite'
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
    if (projects.length) files['summary.md'] += '\n## 網站原始碼\n\n' + projects.join('\n') + '\n'
    writeFileSync(join(dir, 'report.html'), files['report.html'])
    writeFileSync(join(dir, 'summary.md'), files['summary.md'])
    writeFileSync(join(dir, 'metadata.json'), JSON.stringify(meta, null, 2) + '\n')
    return dir
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw Error('node evals/archive.ts RUN')
  console.log(archive(process.argv[2]))
}
