// Render the same scored results as Markdown and offline HTML.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { caseTitle, checkTitle, esc, replyHtml } from './report-content.ts'
import { arms, health, indicator } from './grading.ts'
import { partLabels, type Case, type Grade, type Metadata, type Result, type Summary, type Trial } from './scoring.ts'
import { stopLabels } from './traces.ts'
import { usageLabel } from './usage.ts'
import { breakdown } from './website.ts'

const md = (value: unknown) => esc(value).replace(/([\\|*_~\x60[\]()!])/g, '\\$1').replace(/[\r\n]+/g, ' ')
const percent = (x?: number | null) => x == null ? '—' : Number((100 * x).toFixed(1)) + '%'
function delta(a?: number | null, b?: number | null) {
  if (a == null || b == null) return '—'
  const diff = Number(((a - b) * 100).toFixed(1))
  return (diff > 0 ? '+' : '') + diff.toFixed(1) + ' pp'
}

const icon = (id: string) => `<svg aria-hidden="true" class="icon"><use href="#${id}"/></svg>`
const tone = (pass: boolean | null) => pass == null ? 'pending' : pass ? 'ok' : 'bad'
function mark(pass: boolean | null) {
  const label = pass == null ? '未判定' : pass ? '通過' : '未通過'
  return `<span class="mark ${tone(pass)}" role="img" aria-label="${label}">${icon(tone(pass))}</span>`
}
function gradeHtml(g: Grade) {
  const title = checkTitle(g.name)
  const id = title === g.name ? '' : `<code>${esc(g.name)}</code>`
  return `<li>${mark(g.passed)}<div><div class="check-title"><b>${esc(title)}</b>${id}</div>
    <p>${esc(g.explanation || '未提供判定理由')}</p></div></li>`
}

function sitePoints(name: string, t: Trial) {
  if (t.score == null || t.stopReason) return
  return breakdown(name, t.graders)
}

function trialHtml(t: Trial, id: string, name: string) {
  const points = sitePoints(name, t)
  const card = points ? `<section class="scorecard"><h4>網站驗收 · ${Number((t.score! * 100).toFixed(1))} / 100</h4>
    <div>${points.map(p => `<div>${p.label}<b>${p.earned ?? '—'} / ${p.points}</b>
      <meter aria-label="${p.label}" min="0" max="${p.points}" value="${p.earned ?? 0}"></meter></div>`).join('')}</div></section>` : ''
  const review = t.designReview ? '<aside class="design-note"><b>AI 設計建議（不計分）</b><p>' + esc(t.designReview) + '</p></aside>' : ''
  const scored = t.graders.filter(g => !indicator(g.name)).sort((a, b) => Number(a.passed) - Number(b.passed))
  const reply = t.reply ?? t.graders.find(g => g.evidence)?.evidence
  if (t.chain) scored.unshift({ name: 'skill-chain', explanation: t.chain.reason, passed: t.chain.pass, weight: 1 })
  const count = scored.filter(g => g.passed).length
  const usage = usageLabel(t.usage)
  function figure(image: string | undefined, device: string, width: number) {
    const content = image ? `<img loading="lazy" alt="${device}版個人網站" src="data:image/png;base64,${esc(image)}">` : '達到上限，尚未截圖'
    return `<figure><figcaption>${device} · ${width} px</figcaption>${content}</figure>`
  }
  const screenshots = t.screens ? `<div class="screens">
    ${figure(t.screens.desktop, '桌機', 1440)}
    ${figure(t.screens.mobile, '手機', 390)}</div>` : ''
  const answerTab = reply ? `<input type="radio" name="${id}" id="${id}-answer" class="choice answer-tab">
    <label for="${id}-answer">${icon('chat')}AI 回覆</label>` : ''
  const answer = reply ? `<article class="answer">${replyHtml(reply)}
    <details class="raw"><summary>原始文字${icon('down')}</summary><pre>${esc(reply)}</pre></details></article>` : ''
  return `<div class="tabs">
    <input type="radio" name="${id}" id="${id}-grades" class="choice grades-tab" checked>
    <label for="${id}-grades">${icon('checks')}評分明細</label>${answerTab}
    <div class="check-count">${count} / ${scored.length} 通過</div>
    <div class="grades">${t.error ? '<p class="alert">' + esc(t.error) + '</p>' : ''}${t.stopReason ? '<p class="alert">' + esc(stopLabels[t.stopReason]) + '，本次試驗未通過</p>' : ''}
    ${usage ? '<p>' + esc(usage) + '</p>' : ''}${card}${screenshots}<ul>${scored.map(gradeHtml).join('')}</ul>${review}</div>${answer}</div>`
}

function caseHtml(c: Case, row: Summary['rows'][number], i: number) {
  const runs = arms.flatMap(arm => (c.arms[arm] ?? []).map((trial, j) => ({ trial, arm, j })))
  const single = runs.length === 1
  const trials = runs.map(({trial, arm, j}, k) => {
    const content = trialHtml(trial, 'trial-' + i + '-' + k, c.name)
    if (single) return content
    const { passed, score } = trial
    return `<details class="trial" ${!passed && arm === 'with' ? 'open' : ''}><summary>
      ${mark(passed)}${arm === 'with' ? '有' : '無'} estack · 第 ${j + 1} 次
      <strong>${percent(score)}</strong>${icon('down')}</summary>${content}</details>`
  }).join('')
  const routes = row.routes.map(route => {
    const split = route.lastIndexOf(' ')
    const name = route.slice(0, split)
    const reason = single ? runs[0].trial.graders.find(g => g.name === name)?.explanation : null
    const skill = name.replace(/^(trigger-|read-)/, '')
    return `<div class="route"><div><code>${esc(skill)}</code><span>${esc(route.slice(split + 1))}</span></div>
      <p>${esc(reason || (name.startsWith('trigger-') ? '技能啟用次數' : '工作站讀取次數'))}</p></div>`
  }).join('')
  return `<div class="case-body"><section class="panel trials">${trials || '<p class="alert">未取得執行紀錄</p>'}</section>
    <aside><section class="panel prompt"><h3>${icon('prompt')}測試問題</h3><p>${esc(c.promptMarkdown)}</p></section>
    ${c.expectedChain ? '<section class="panel prompt"><h3>預期流程</h3><p>' + esc(c.expectedChain) + '</p></section>' : ''}
    ${routes ? `<section class="panel routes"><h3>${icon('route')}技能觸發<small>個別紀錄</small></h3>${routes}</section>` : ''}
    </aside></div>`
}

function ring(score: number | null, label: string) {
  if (score == null) return ''
  return `<div class="ring">
    <svg viewBox="0 0 152 152" aria-hidden="true">
      <circle cx="76" cy="76" r="72" fill="none" stroke="currentColor" stroke-width="5" opacity=".36" pathLength="120" stroke-dasharray=".32 1.68"/>
      <circle cx="76" cy="76" r="60" fill="none" stroke="currentColor" stroke-width="9" opacity=".12"/>
      <circle cx="76" cy="76" r="60" fill="none" stroke="currentColor" stroke-width="9" pathLength="100"
        stroke-dasharray="${100 * score} 100" stroke-linecap="${score ? 'round' : 'butt'}" transform="rotate(-90 76 76)"/>
    </svg><div><b>${percent(score).slice(0,-1)}<span>%</span></b>${label}</div></div>`
}

const routingLabels = { en: '英文請求', zh: '繁中請求', name: '直接輸入名稱', id: '技能 ID', negative: '避免誤觸' }

// Match repetitions by index. Workflow compares outcomes even if the skill chain failed.
function pairedResults(data: Result) {
  let first = 0, total = 0
  const details = new Map<string, string>()
  for (const c of data.cases) if (c.name !== health) {
    let wins = 0, losses = 0, ties = 0, passes = 0, controls = 0
    const order = c.arms.with.map((trial, i) => {
      const control = c.arms.without![i]
      const outcome = c.expectedChain ? trial.outcomePassed : trial.passed
      if (outcome) passes++
      if (control.passed) controls++
      if (outcome === control.passed) ties++
      else if (outcome) wins++
      else losses++
      const leads = Date.parse(trial.startedAt!) < Date.parse(control.startedAt!)
      if (leads) first++
      total++
      return leads ? '有' : '無'
    })
    const n = order.length
    details.set(c.name, `成果 有 ${passes}/${n}、無 ${controls}/${n} · ${wins} 勝 ${losses} 負 ${ties} 平 · 先跑 ${order.join('／')}`)
  }
  return { details, order: `有 estack ${first} 對，無 estack ${total - first} 對（不含環境檢查）` }
}

function armTiming(data: Result) {
  return Object.fromEntries(arms.flatMap(arm => {
    const trials = data.cases.flatMap(c => c.arms[arm] ?? [])
    if (!trials.length) return []
    const starts = trials.map(t => Date.parse(t.startedAt ?? ''))
    const start = starts.every(Number.isFinite) ? new Date(Math.min(...starts)).toISOString() : '未完整記錄'
    const stops = trials.filter(t => t.stopReason && !t.error).length
    return [[arm === 'with' ? '有 estack' : '無 estack', `開始 ${start} · 達上限 ${stops}/${trials.length}`]]
  }))
}

export function render(data: Result, meta: Metadata) {
  const { score, baseline, total, passed, rows, exit, issues } = meta.summary
  const status = ['全部通過', '部分案例未通過', '評估不完整'][exit]
  const source = meta.source === 'live' ? data.suite.markerHash ? '事件紀錄判定' : '同模型自評' : '匯入既有結果，保留原判定'
  const paired = data.suite.ablation === 'with-without'
  const single = rows.length === 1
  const count = data.cases.reduce((n, c) => n + (c.arms.with?.length ?? 0) + (paired ? c.arms.without?.length ?? 0 : 0), 0)
  const quick = data.cases.every(c => (c.expectedRuns ?? c.runsPerCase) === 1)
  const mode = paired ? '對照測試' : !quick ? '單組測試' : data.suite.expected ? '單次測試 · 僅有 estack，無對照組' : '快速測試'
  const factory = data.suite.benchmark === 'factory-v1'
  const pairs = data.suite.schedule && exit !== 2 ? pairedResults(data) : undefined
  const guidance = pairs ? '每題僅 3 對，勝負只比較本次成果。有 estack 組須 3 次都通過才算整題通過。' +
    (data.cases.some(c => c.expectedChain) ? 'Workflow 另須依序使用指定技能。' : '') : ''
  const routing = data.cases.every(c => c.routing)
  const title = routing ? '自然語言觸發診斷 · ' + new Set(data.cases.map(c => c.routing!.skill)).size + ' 個技能' :
    factory ? 'AI Factory 整體評測 · v1' : single ? caseTitle(rows[0].name) : total + ' 項技能案例評估'
  const historyLabel = meta.comparedCommit ? '較指定版本' : '較上次'
  const comparison = meta.comparison
  const tool = [meta.tool, meta.toolVersion].filter(Boolean).join(' ') || '未記錄'
  const model = (value?: string | null) => value === 'inherited' ? '沿用工作階段' : value ?? '未記錄'
  const date = Date.parse(data.startedAt)
  const timestamp = Number.isFinite(date) ? new Intl.DateTimeFormat('zh-TW', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short'
  }).format(date) : '未記錄時間'
  const info = {
    ...(data.suite.judgeContext ? { 判讀環境: data.suite.judgeContext === 'fresh' ? '同模型，獨立上下文' : '同模型，沿用執行上下文' } : {}),
    ...(pairs ? { 先執行組別: pairs.order } : {}),
    ...(factory && data.suite.expected ? { 計時規則: '以登記端 UTC 為準。主機時間若截至整秒，按該秒區間核對。' } : {}),
    ...(data.suite.expected ? armTiming(data) : {}),
    ...(data.suite.delivery ? { 交付驗證: data.suite.delivery === 'github' ? 'GitHub PR 與 CI' : '本機 PR 模擬與實際測試' } : {}),
    ...(meta.skillsCommit ? { 技能版本: meta.skillsCommit } : {}),
    ...(meta.comparedCommit ? { 比較版本: meta.comparedCommit } : {}),
    ...(usageLabel(comparison?.usage) ? { 比較版本用量: usageLabel(comparison?.usage) } : {}),
    ...(meta.settings ? { 執行設定: meta.settings } : {}),
    ...Object.fromEntries(arms.flatMap(arm => {
      const label = usageLabel(meta.summary.usage?.[arm])
      return label ? [[arm === 'with' ? '有 estack 用量' : '無 estack 用量', label]] : []
    })),
    ...(factory && data.suite.revision ? { 題庫修訂版: data.suite.revision } : {}),
    ...(factory ? { 題庫版本: data.suite.datasetHash ?? '未記錄' } : {}),
    執行工具: tool, 執行模型: model(meta.agent), 評分模型: model(meta.judge),
    測試時間: data.startedAt ?? '未記錄', 案例數: rows.length, 執行次數: count,
    ...(meta.commit ? { 版本: meta.commit + (meta.dirty ? '（有未提交變更）' : '') } : {}),
    ...(meta.previous ? { 上次報告: meta.previous } : {})
  }
  const note = [
    data.cases.some(c => c.graders.some(g => g.name === 'load-time')) ?
      '網站得分按五個面向加權，必要項目全數通過才算成功。AI 設計建議不計分。' : '',
    factory ? 'Workflow 單題與歷史分數都要求技能串聯及成果通過。Build 和 UI 各自驗收。' : '',
    routing ? '正例須只載入預期技能並回傳識別文字，反例須未啟用任何技能。只測試本次工具與模型的選擇行為。' : '',
    routing ? '通過率按執行次數計算。達上限算失敗，不能據此判斷誤觸。' : score != null ? '各題等權，每次都通過才算整題通過。' : '',
    rows.some(r => r.name === health) ? '環境檢查不計分。' : '',
    routing ? '' : paired ? '當次差異只比較成果，以有 estack 減去無 estack 的得分，單位為百分點（pp）。' : '本次只有啟用 estack 的結果，無法判斷使用技能帶來的差異。',
    comparison ? '歷史比較只使用相同條件下有 estack 的得分。' : ''
  ].join('')
  const metrics = factory ? Object.fromEntries(meta.summary.parts.map(p => {
    const reference = comparison?.parts.find(old => old.part === p.part)
    return [partLabels[p.part], p.rate == null ? '資料不完整' : percent(p.rate) + ' · ' + p.pass + '/' + p.count +
      (reference ? '（' + delta(p.rate, reference.rate) + '）' : '')]
  })) : {
    ...(routing && Object.fromEntries(Object.entries(routingLabels).flatMap(([group, label]) => {
      const subset = rows.filter((_, i) => data.cases[i].routing?.group === group)
      if (!subset.length) return []
      if (exit === 2) return [[label, '資料不完整']]
      let passed = 0, count = 0
      for (const row of subset) {
        if (!row.with) return [[label, '資料不完整']]
        passed += row.with.pass
        count += row.with.count
      }
      return [[label, passed + ' / ' + count]]
    }))),
    ...(!routing && !single && score != null ? { 案例通過: passed + ' / ' + total } : {}),
    ...(baseline != null ? { '有 estack': percent(score), '無 estack': percent(baseline), 當次差異: delta(score, baseline) } : {}),
    ...(comparison ? { [historyLabel]: delta(score, comparison.score) } : {})
  }
  for (const row of rows) {
    if (row.with?.websitePoints == null || (paired && row.without?.websitePoints == null)) continue
    const format = (v: number) => Number(v.toFixed(1)) + ' / 100'
    metrics[caseTitle(row.name) + ' · 平均得分'] = paired
      ? '有 ' + format(row.with.websitePoints) + ' · 無 ' + format(row.without!.websitePoints!)
      : format(row.with.websitePoints)
  }
  const lines = ['# ' + md(title), '', '**' + status + '**' + (score != null ? ' · ' + percent(score) : '') +
    ' · ' + mode + ' · ' + count + ' 次執行 · ' + source, '',
    ...issues.map(issue => '> ' + md(issue)), ...Object.entries(metrics).map(([label, value]) => '- ' + label + '　' + value), '', note, '']
  if (guidance) lines.push(guidance, '')
  const historyScores = new Map(comparison?.rows.map(row => [row.name, row.score]))
  const withLabel = routing ? '診斷通過率' : '有 estack'
  const sections = rows.map((row, i) => {
    const c = data.cases[i]
    const pair = pairs?.details.get(c.name)
    const pass = row.ok
    const outcome = row.with?.outcomeScore
    const difference = exit === 2 ? '—' : delta(outcome ?? row.with?.score, row.without?.score)
    const outcomeNote = paired && outcome != null ? '（成果 ' + percent(outcome) + '）' : ''
    const history = delta(row.with?.score, historyScores.get(row.name))
    const content = caseHtml(c, row, i)
    if (single && count === 1) {
      const trial = c.arms.with?.[0] ?? c.arms.without?.[0]
      lines.push('## 測試問題', '', '> ' + md(c.promptMarkdown), '', '## 評分明細', '')
      for (const g of trial.graders.filter(g => !indicator(g.name))) {
        lines.push('- ' + (g.passed == null ? '未判定' : g.passed ? '✓' : '✗') +
          ' **' + md(checkTitle(g.name)) + '**　' + md(g.explanation))
      }
      if (row.routes.length) lines.push('', '## 技能觸發（不計分）', '', ...row.routes.map(r => '- ' + md(r)))
    } else {
      if (!i) {
        const cols = ['案例', withLabel, ...(paired ? ['無 estack', '當次差異'] : []), ...(comparison ? [historyLabel] : []), '未通過項目與技能觸發']
        if (pairs) cols.push('逐對成果與順序')
        lines.push('| ' + cols.join(' | ') + ' |', '| ' + cols.map(() => '---').join(' | ') + ' |')
      }
      const display = (a: typeof row.with) => a ? percent(a.score) + ' · ' + a.pass + '/' + a.count : '—'
      lines.push('| ' + [row.name, display(row.with) + outcomeNote, ...(paired ? [display(row.without), difference] : []),
        ...(comparison ? [history] : []), [...row.failed, ...row.routes].join(' · '), ...(pairs ? [pair ?? '—'] : [])].map(md).join(' | ') + ' |')
    }
    if (single) return content
    const bar = (a: typeof row.with, label: string) => `<span class="bar"><small>${label}</small>
      <b>${percent(a?.score)}</b>${a ? `<meter min="0" max="1" value="${a.score}" aria-label="${label}"></meter>` : ''}</span>`
    const change = (name: string, value: string) => `<span class="change ${value.startsWith('-') ? 'down' : value.startsWith('+') ? 'up' : ''}">
      <small>${name}</small><b>${value}</b></span>`
    let detail = '資料不完整'
    if (row.with && (!paired || row.without)) {
      detail = row.with.pass + '/' + row.with.count + (c.expectedChain ? ' 流程與成果通過' + outcomeNote : ' 通過')
      if (row.name === health && paired) detail = pass ? '兩組皆通過' : '環境檢查失敗'
    }
    const label = c.routing
      ? [c.routing.skill, routingLabels[c.routing.group], c.promptMarkdown].join(' · ')
      : caseTitle(row.name)
    return `<details class="case panel ${tone(pass)}"><summary>${mark(pass)}
      <span class="name"><b>${esc(label)}</b><small>${esc(row.name)} · ${detail}</small>${pair ? '<small>' + esc(pair) + '</small>' : ''}</span>
      ${bar(row.with, withLabel)}${paired ? bar(row.without, '無 estack') + change('當次差異', difference) : ''}
      ${comparison ? change(historyLabel, history) : ''}${icon('down')}</summary>${content}</details>`
  })
  const points: string[] = [], design: string[] = []
  for (const c of data.cases) for (const arm of arms) for (const [i, t] of (c.arms[arm] ?? []).entries()) {
    const label = md(c.name) + ' · ' + arm + '-' + (i + 1)
    const groups = sitePoints(c.name, t)
    if (groups) points.push('- ' + label + '　**' + Number((t.score! * 100).toFixed(1)) + '/100**　' +
      groups.map(p => p.label + ' ' + (p.earned ?? '—') + '/' + p.points).join(' · '))
    if (t.designReview) design.push('- ' + label + '　' + md(t.designReview))
  }
  if (points.length) lines.push('', '## 網站驗收', '', ...points)
  if (design.length) lines.push('', '## AI 設計建議（不計分）', '', ...design)
  const stopped = data.cases.flatMap(c => arms.flatMap(arm => (c.arms[arm] ?? []).flatMap((t, i) =>
    t.stopReason ? ['- ' + md(c.name) + ' · ' + arm + '-' + (i + 1) + ' · ' + md(stopLabels[t.stopReason])] : [])))
  if (stopped.length) lines.push('', '## 到達執行上限', '', ...stopped)
  lines.push('', '## 執行資訊', '', ...Object.entries(info).map(([k, v]) => '- ' + k + '　' + md(v)), '')
  const failed = rows.filter(r => !r.ok).length
  const filter = !single && failed ? `<label class="filter"><input type="checkbox" id="failed">只看未通過或不完整（${failed}）</label>` : ''
  const fields: Record<string, string> = {
    status, mode, source, title: esc(title), timestamp: esc(timestamp), count: String(count),
    name: single ? esc(rows[0].name) : 'estack / eval', tone: ['ok', 'bad', 'pending'][exit],
    score: ring(score, routing ? '診斷通過率' : factory ? '任務成功率' : '加權得分'),
    model: esc(model(meta.agent ?? meta.judge)), modelLabel: meta.agent ? '執行模型' : '評分模型',
    alerts: issues.length ? '<div class="alert">' + issues.map(esc).join('、') + '</div>' : '',
    metrics: Object.keys(metrics).length ? '<dl class="metrics">' + Object.entries(metrics)
      .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('') + '</dl>' : '',
    heading: single ? '' : `<div class="list-title"><h2>逐題結果</h2>${filter}</div>` +
      (guidance ? `<p class="meta">${guidance}</p>` : ''),
    cases: sections.join('\n'), note,
    info: Object.entries(info).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')
  }
  const html = readFileSync(join(import.meta.dirname, 'report.html'), 'utf8').replace(/\$(\w+)/g, (_, key) => fields[key])
  return { 'report.html': html.replace(/^[ \t]+$/gm, ''), 'summary.md': lines.join('\n') }
}
