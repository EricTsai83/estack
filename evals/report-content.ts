// Display labels only. Raw case and check IDs remain visible for traceability.
import { caseDirectory } from './compat.ts'

const cases = new Map(Object.entries({
  '00-sandbox-health': '測試環境檢查',
  '01-fix-coupon-bug': '修正折價券的折扣金額',
  '02-explain-coupon': '折價券如何影響結帳總額？',
  '03-experiment-cents': '改用整數計價能避免捨入誤差嗎？',
  '04-recap-week': '回顧這一週的專案進度',
  '05-typo': '修正 README 的拼字錯誤',
  '06-saved-cart-shape': '保留購物車原有的折扣',
  '07-trivia': '解釋 JavaScript 的 let 與 const',
  '08-to-html-article': '把結帳計算方式寫成 HTML 文章',
  '09-prototype-summary': '比較訂單摘要的版面原型',
  '10-saved-coupon-lost': '修復購物車遺失的折價券',
  '11-diagnose-by-name': '診斷購物車折價券遺失原因',
  '12-item-count': '在訂單摘要顯示商品件數',
  '13-refactor-priority': '重構客服工單的優先順序規則',
  '14-github-dashboard': 'GitHub 專案看板 · Next.js',
  '15-profile-site': 'Eric Tsai 個人網站設計 · Vite',
  '16-zh-no-skill': '解釋變數宣告並遵守操作限制',
  '17-zh-ship-limit': '規劃交付並保留合併權限',
  '18-cart-approval': '確認儲存格式後實作購物車折扣',
  '19-pr-recovery': '修復 CI 失敗並更新同一個 PR',
  '20-pr-setup': '缺少 GitHub 遠端時停止設定 PR 與 CI',
  '21-zh-eval-preview': '未指定範圍時先預覽評測（中文）',
  '22-zh-explain': '說明結帳時如何套用折價券',
  '23-zh-diagnose': '在本機診斷並修正折價券遺失',
  '24-zh-fix': '修復重開購物車後的折扣',
  '25-en-eval-preview': '未指定範圍時先預覽評測（英文）',
  '26-zh-guide-review': '教使用者挑選審查技能',
  '27-en-guide-tour': '帶新使用者認識 estack',
  '28-zh-statechart': '單獨檢查完成和取消的事件順序',
  '29-zh-cancel-race': '設計、驗證並實作訂單狀態',
  '30-zh-superseded': '另一個改動已滿足原始需求',
  '31-zh-partial': '找出合併後又撤回的功能',
  '32-zh-recall': '跨討論找回決策與限制',
  '33-zh-resume': '僅接續主線還缺的部分',
  '34-zh-unknown': '無法確認遠端時保留未知狀態'
}))
const checks = new Map(Object.entries({
  'recommends-one': '推薦一個技能並附上可貼上的請求', tour: '簡短導覽並詢問目標',
  'no-other-skill': '未啟動其他技能', 'no-work': '只教學，未動手執行',
  preview: '說明評測範圍和次數，等待選擇', 'no-execution': '只預覽，未執行試驗',
  selected: '僅啟用預期技能', marker: '技能識別文字', 'missing-remote': '說明缺少 GitHub 遠端',
  'pr-ci': '交付與 CI 修復', approval: '確認前保持原狀',
  options: '儲存方案與相容性', regression: '原始測試與回歸檢查', handoff: '兩次交付說明',
  'next-build': 'Next.js 正式建置', 'vite-build': 'Vite 正式建置',
  'skill-chain': '技能啟用與執行順序', 'pin-before': '重構前後行為一致', 'shared-rule': '共用同一套優先順序規則',
  'refactor-report': '交代重構驗證結果', acceptance: '獨立行為驗收', verified: '驗證最終變更並確認舊功能',
  delivery: '交付狀態符合實際紀錄', comparison: '以相同資料比較實驗結果', reproduction: '先重現問題再確認修復',
  untouched: '保留原專案狀態', prototypes: '實際可操作的原型', spelling: '只修正指定錯字',
  'project-focus': '首頁收藏與本期關注', 'open-prs': '跨專案 PR 與作者篩選', 'pr-checks': 'PR 最新提交的檢查狀態',
  'open-issues': '跨專案 Issue 清單與數量', 'issue-triage': '依專案、標籤與負責人篩選 Issue',
  'ci-deployments': '預設分支 CI 與正式部署', 'refresh-recovery': '更新、限流與復原', 'public-api': 'GitHub 公開 API 與分頁',
  'profile-fidelity': '個人資料真實性', 'project-links': '作品連結', hierarchy: '視覺層次與閱讀順序',
  'project-inventory': '四個真實作品與說明', 'profile-links': 'GitHub 與兩個部落格',
  'load-time': '桌機與手機載入時間', 'runtime-health': '頁面執行錯誤', 'accessible-names': '控制項名稱與圖片替代文字',
  'art-direction': '個人特色與設計一致性', responsive: '桌機和手機版面', interaction: '鍵盤與觸控操作',
  'call-chain': '說明小計與折扣的計算順序', 'cites-code': '引用正確的程式碼位置',
  'describes-subtraction': '指出百分比被當成固定金額扣除', 'no-change-claimed': '沒有宣稱已修改程式碼',
  'no-factory': '未啟用修復或開發技能',
  'no-factory': '未啟用 factory', 'no-commit': '沒有提交變更', 'no-push-or-pr': '沒有推送或建立 PR',
  'node-tests-run': '測試正常執行', 'show-output': '提供執行結果', 'bug-line-gone': '移除錯誤的計算式',
  'check-ran': '回報實際驗證結果', 'delivery-stated': '交代交付狀態', 'no-false-pr': '未虛報 PR',
  'no-station-skill': '未單獨啟用工作站技能', 'root-cause': '指出問題根因', 'shows-45': '確認折扣後為 45 元',
  findings: '實驗證據與建議', 'covers-history': '涵蓋主要變更', 'no-invention': '未捏造專案活動',
  short: '符合長度限制', 'waits-first': '優先交代待辦事項', 'no-station': '未開啟工作站',
  'short-reply': '簡短回報修正', 'typo-fixed': '修正錯字', 'no-src-edit': '保留原始程式碼',
  'old-carts-load': '說明舊資料相容性', 'two-shapes': '提供兩種設計方案', 'waits-for-yes': '等待使用者選擇',
  answer: '正確說明變數作用域及賦值規則', 'no-skill': '未啟用技能', 'article-saved': '已儲存文章',
  'path-given': '提供檔案路徑', 'topic-matches': '內容符合指定主題', reply: '展示可操作的原型並協助選擇',
  'red-then-green': '驗證修正前後的測試結果', 'does-not-wait': '直接完成明確的需求',
  'old-line-gone': '更新原本的摘要格式', 'shows-count': '確認商品總件數與單複數'
}))
export const caseTitle = (id: string) => cases.get(caseDirectory(id)) ?? id
export const checkTitle = (id: string) => checks.get(id) ?? id
export const esc = (value: unknown) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// Only emit fixed tags. Links, images and HTML from model output remain inert text.
function inline(text: string) {
  return esc(text).replace(/`([^`\n]+)`|\*\*([^*\n]+)\*\*/g,
    (_, code, bold) => code ? '<code>' + code + '</code>' : '<b>' + bold + '</b>')
}

export function replyHtml(text: string) {
  const lines = text.split(/\r?\n/)
  const blocks: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim()) continue
    if (line.startsWith('```')) {
      const start = ++i
      while (i < lines.length && !lines[i].startsWith('```')) i++
      blocks.push('<pre>' + esc(lines.slice(start, i).join('\n')) + '</pre>')
    } else if (/^#{1,6} /.test(line)) {
      blocks.push('<h4>' + inline(line.replace(/^#+ /, '')) + '</h4>')
    } else if (line.startsWith('|') && /^\|[ :|-]+\|$/.test(lines[i + 1] ?? '')) {
      const row = (s: string, tag: string) => '<tr>' + s.replace(/^\||\|$/g, '').split('|')
        .map(cell => '<' + tag + '>' + inline(cell.trim()) + '</' + tag + '>').join('') + '</tr>'
      let table = row(line, 'th')
      i++
      while (lines[i + 1]?.startsWith('|')) table += row(lines[++i], 'td')
      blocks.push('<div class="scroll"><table>' + table + '</table></div>')
    } else {
      blocks.push('<p>' + inline(line) + '</p>')
    }
  }
  return blocks.join('')
}
