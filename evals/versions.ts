// Resolve the exact Git objects before the agent exports skills to disposable fixtures.
import { runCli } from './cli.ts'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export function pin(ref: string) {
  if (!ref || ref.startsWith('-') || ref.includes(':')) throw Error('無效的 Git 版本')
  const git = (rev: string) => execFileSync('git', ['rev-parse', '--verify', '--end-of-options', rev],
    { encoding: 'utf8' }).trim()
  const skillsCommit = git(ref + '^{commit}')
  return { skillsCommit, skillsTree: git(skillsCommit + ':skills') }
}

type Revision = { skillsCommit?: string, skillsTree?: string }

export function verifyRevision({ skillsCommit, skillsTree }: Revision) {
  if (!skillsCommit || !/^[a-f0-9]{40}$/.test(skillsCommit) || pin(skillsCommit).skillsTree !== skillsTree)
    throw Error('技能版本與 Git 目錄不符')
}

// Check the actual exported files and executable bits without touching the Git index.
export function verifiedExport(revision: Revision, runDir?: string) {
  if (revision.skillsCommit === undefined && revision.skillsTree === undefined) return
  verifyRevision(revision)
  if (!runDir) throw Error('缺少版本目錄')
  const dir = join(runDir, 'skills')
  const tree = execFileSync('git', ['ls-tree', '-rz', revision.skillsTree!], { encoding: 'utf8' })
  const entries = new Set(tree.split('\0').filter(Boolean))
  if (!lstatSync(dir).isDirectory() || !entries.size) throw Error('缺少技能檔案')
  for (const file of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue
    if (!file.isFile()) throw Error('技能目錄含連結或特殊檔案')
    const path = join(file.parentPath, file.name)
    const bytes = readFileSync(path)
    const blob = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
    const mode = lstatSync(path).mode & 0o111 ? '100755' : '100644'
    if (!entries.delete(mode + ' blob ' + blob + '\t' + path.slice(dir.length + 1))) throw Error('技能檔案與 Git 不符 ' + path.slice(dir.length + 1))
  }
  if (entries.size) throw Error('匯出的技能檔案不完整 ' + [...entries].map(line => line.split('\t')[1]).join(', '))
  return dir
}

runCli(import.meta, () => {
  if (!process.argv[3] && execFileSync('git', ['status', '--porcelain', '--', ':(top)skills'], { encoding: 'utf8' }).trim())
    console.error('警告：比較對象為 HEAD，未提交的技能變更不在比較範圍內。')
  const base = pin(process.argv[2])
  const candidate = pin(process.argv[3] ?? 'HEAD')
  if (base.skillsTree === candidate.skillsTree) throw Error('兩個版本的技能目錄相同')
  console.log(JSON.stringify({ base, candidate }, null, 2))
})
