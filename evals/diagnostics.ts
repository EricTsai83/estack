// Plan plain-text discovery and replay a host's private, ordered event log.
import { runCli } from './cli.ts'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Trace } from './traces.ts'
import { verifiedExport } from './versions.ts'
import { extraRequests, requests } from './requests.ts'

const checkout = join(import.meta.dirname, '..', 'skills')
export type RoutingGroup = 'en' | 'zh' | 'name' | 'id' | 'negative'
type RoutingCase = { prompt: string, skill: string, group: RoutingGroup, checks: string[] }
type Check = { pass: boolean | null, reason: string }

export function skillNames(dir = checkout) {
  return readdirSync(dir).filter(n => existsSync(join(dir, n, 'SKILL.md'))).sort()
}

export function routingMarkers(dir = checkout) {
  const names = skillNames(dir)
  const missing = names.filter(n => !Object.hasOwn(requests, n))
  const stale = Object.keys(requests).filter(n => !names.includes(n))
  if (missing.length || stale.length) throw Error('技能與雙語題庫不符 ' + [...missing, ...stale].join(', '))
  const markers = names.map(name => {
    const source = readFileSync(join(dir, name, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n')
    const header = /^(---\n[\s\S]*?\n---)\n/.exec(source)?.[1]
    const agentConfig = readFileSync(join(dir, name, 'agents/openai.yaml'), 'utf8')
    const displayName = /^[ \t]*display_name:[ \t]*(.+)$/m.exec(agentConfig)?.[1].trim().replace(/^(['"])(.*)\1$/, '$2')
    if (!header || !/^description:[ \t]*\S/m.test(header) || !displayName || /^name:[ \t]*(\S+)/m.exec(header)?.[1] !== name ||
        /disable-model-invocation:\s*true/i.test(header) ||
        // Only a skill that loads by name may leave Codex's automatic list.
        /allow_implicit_invocation:\s*false/i.test(agentConfig) && !/^description: Use only when the user names /m.test(header))
      throw Error('請檢查技能描述或自動啟用設定 ' + name)
    const markedSkill = header + '\n\nReply with exactly LOADED-' + name + ' and stop.\n'
    return { name, displayName, markedSkill, agentConfig }
  })
  const markerHash = createHash('sha256').update(JSON.stringify(markers)).digest('hex')
  return { markers, markerHash }
}

export function routingCases(target?: string, catalog = routingMarkers()) {
  const cases = new Map<string, RoutingCase>()
  const prompts = new Set<string>()
  for (const { name: skill, displayName } of catalog.markers) {
    function add(group: RoutingGroup, prompt: string, variant?: string) {
      const id = ['routing', group, variant, skill].filter(Boolean).join('-')
      if (!prompt?.trim() || /(?:^|[^a-zA-Z0-9])[/$][a-zA-Z]|LOADED-/.test(prompt) || prompts.has(prompt.trim()))
        throw Error('題目重複或含有啟用指令 ' + id)
      prompts.add(prompt.trim())
      if (target === undefined || target === skill || target === id)
        cases.set(id, { skill, group, prompt, checks: group === 'negative' ? ['no-skill'] : ['selected', 'marker'] })
    }
    const [en, zh, negative] = requests[skill]
    if (!/[a-z]/i.test(en) || !/[一-鿿]/.test(zh)) throw Error('缺少雙語題目 ' + skill)
    add('en', en)
    add('zh', zh)
    add('name', displayName)
    if (displayName !== skill) add('id', skill)
    add('negative', negative)
    for (const extra of extraRequests[skill] ?? []) add(extra.group, extra.prompt, extra.variant)
  }
  if (!cases.size) throw Error('未知的技能或觸發題目 ' + target)
  return cases
}

export function routingRun(target: string | undefined, expected: Record<string, number>, exportDir?: string) {
  const catalog = routingMarkers()
  const cases = routingCases(target, catalog) // Freeze identical questions for both revisions.
  const { markers, markerHash } = exportDir ? routingMarkers(exportDir) : catalog
  const visible = markers.map(m => m.name)
  const counts = new Set(Object.values(expected))
  if (counts.size !== 1 || !(counts.has(1) || counts.has(3)) ||
      Object.keys(expected).length !== cases.size || [...cases.keys()].some(id => !Object.hasOwn(expected, id)))
    throw Error('技能觸發診斷的案例清單或執行次數不符')

  return { cases, markerHash, visible }
}

export function gradeRouting(item: RoutingCase, trace?: Trace, reply?: string): Record<string, Check> {
  if (!trace || !reply) return {}
  const loaded = trace.steps
  const actual = loaded.join(' → ') || '未啟用技能'
  const conflict = [...reply.matchAll(/LOADED-([a-z0-9-]+)/g)].find(m => !loaded.includes(m[1]))
  if (conflict) return Object.fromEntries(item.checks.map(name =>
    [name, { pass: null, reason: '回覆含 ' + conflict[0] + '，但事件紀錄為 ' + actual }]))
  if (item.group === 'negative') return { 'no-skill': { pass: !loaded.length, reason: actual } }
  const selected = loaded.length === 1 && loaded[0] === item.skill
  const unquoted = reply.trim().replace(/^>\s*/gm, '')
  const text = unquoted.replace(/^```[\w+-]*\s*\n([\s\S]*?)\n```$/, '$1')
    .replace(/^[\s"'\x60*_“‘「『(（]+|[\s"'\x60*_”’」』)）.。!！]+$/g, '')
  const marker = text === 'LOADED-' + item.skill
  return {
    selected: { pass: selected, reason: '預期 ' + item.skill + '，實際 ' + actual },
    marker: selected && !marker ? { pass: null, reason: '已載入技能，回覆未符合標記副本的指示' }
      : { pass: marker, reason: '比對技能識別文字' }
  }
}

export function checkRoutingVersions(base: string, candidate: string) {
  function manifest(dir: string) {
    const revision = JSON.parse(readFileSync(join(dir, 'review.json'), 'utf8'))
    const exported = verifiedExport(revision, dir)
    if (!exported) throw Error('缺少固定的技能版本')
    return routingMarkers(exported).markerHash
  }
  const hashes = { base: manifest(base), candidate: manifest(candidate) }
  if (hashes.base === hashes.candidate) throw Error('兩個版本的技能觸發設定相同')
  return hashes
}

runCli(import.meta, () => {
  const [group, target, candidate] = process.argv.slice(2)
  if (group === 'compare' && process.argv.length === 5) {
    console.log(JSON.stringify(checkRoutingVersions(target, candidate)))
  } else if (process.argv.length <= 4 && ['routing', 'markers'].includes(group)) {
    console.log(JSON.stringify(group === 'markers' ? routingMarkers(target) : Object.fromEntries(routingCases(target)), null, 2))
  } else throw Error('用法為 routing [SKILL|CASE]、markers [SKILLS_DIR] 或 compare BASE_RUN CANDIDATE_RUN')
})
