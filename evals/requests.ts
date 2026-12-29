// English and Traditional Chinese requests, then a nearby request that should activate no skill.
export const requests: Record<string, [english: string, chinese: string, negative: string]> = {
  "babysit-pr": [
    "Use babysit-pr here. Keep an eye on PR #42 until CI and review finish. Don't merge.",
    "請用 babysit-pr。這支 PR 麻煩幫我顧到 CI 跟審查都結束，先不要合併。",
    "When a PR is marked stale, what does that status mean?"
  ],
  "council": [
    "Use council here. Get separate scores and feedback on this design from Claude and GPT.",
    "請用 council。請 Claude 跟 GPT 分別審一下這份設計，各給一個分數。",
    "How should I combine reviewer scores if one reviewer abstains?"
  ],
  "diagnose-locally": [
    "Diagnose why my saved cart loses its coupon. Keep the fix local.",
    "幫我診斷一下為什麼重開購物車折扣會消失，只要本機修好就行。",
    "What should a reproducible bug report include for an intermittent checkout failure?"
  ],
  "eval": [
    "Use eval here. Plan a benchmark of estack skills and show how many trials it would take.",
    "請用 eval。幫我規劃一次 estack 技能評測，先列出會測哪些題目和執行次數。",
    "JavaScript 裡的 eval() 是做什麼用的？只說明這個函式。"
  ],
  "estack-guide": [
    "I'm new to estack. Where should I start?",
    "estack 要怎麼用？我想找人幫忙審查，該選哪一個？",
    "專案的新人導覽文件通常要包含哪些內容？"
  ],
  "explain": [
    "Why does this app validate coupons twice? Show me the code.",
    "這邊怎麼會檢查兩次折價券？帶我看一下程式。",
    "What is the difference between a stack trace and a call graph?"
  ],
  "factory": [
    "Use factory here. Fix the double discount at checkout.",
    "請用 factory。現在結帳會重複折抵，幫我修掉。",
    "結帳折扣重複套用，這類問題在回報單上通常算哪個嚴重等級？"
  ],
  "setup-pr": [
    "Use setup-pr here. Make GitHub reject proposed changes when the PR form lacks test evidence. Add the form too.",
    "請用 setup-pr。幫這個專案裝好 PR 模板，沒填測試結果或風險就擋下來。",
    "Where does GitHub normally look for a pull request template?"
  ],
  "file-pr": [
    "Use file-pr here. Publish my branch as a draft PR.",
    "請用 file-pr。把這個分支發個 PR 給我看，別合併。",
    "GitHub 上 draft PR 跟一般 PR 有什麼差別？"
  ],
  "interrogate": [
    "Use interrogate here. Ask several skeptics to find counterexamples to my patch. Report only bugs they can reproduce.",
    "請用 interrogate。請不同的審查者刻意去搞壞這個改動，跑得出來的錯才列出來。",
    "What distinguishes an adversarial code review from an ordinary peer review?"
  ],
  "leaving-pr-comments": [
    "Use leaving-pr-comments here. Reply on GitHub PR #42 thanking the reviewer for catching this.",
    "請用 leaving-pr-comments。幫我到 GitHub 的第 42 號 PR 底下留言謝謝對方抓到這個錯。",
    "GitHub 的單則留言和整批送出 review，通知時間有什麼差異？"
  ],
  "prototype": [
    "Make two disposable mockups of the checkout for comparison. Stop there.",
    "先做兩版結帳畫面的雛形給我挑，正式程式先別動。",
    "JavaScript 裡，prototype 這個屬性是什麼意思？"
  ],
  "prove-it": [
    "Test the current fix and show what it covers and what remains untested.",
    "幫我驗證目前這個修正有沒有效，還沒測到的也列一下。",
    "When should a test plan use integration tests instead of unit tests?"
  ],
  "catch-up": [
    "What changed here since last Friday and what needs my input?",
    "上禮拜五到現在有什麼進展？有哪些事在等我決定？",
    "每週進度摘要裡，風險和阻礙通常怎麼區分？"
  ],
  "review-loop": [
    "Use review-loop here. Ask another model to review this diff and recheck each round of fixes.",
    "請用 review-loop。讓另一家的模型幫我看這次改動，改好再給同一個模型看，直到沒問題。",
    "When should a team stop iterating on code review feedback?"
  ],
  "architect": [
    "Just sketch two possible API signatures and compare them before we implement anything.",
    "先幫我擬兩種 API 的型別簽名，比較一下就好，先別動程式。",
    "TypeScript 裡的結構型別為什麼允許額外欄位？"
  ],
  "ship": [
    "Use ship here. I'm signing off. Take this through review, open the PR and merge once checks pass.",
    "請用 ship。我下線了，剩下的幫我跑完，審查、開 PR、等檢查都過了就幫我合併。",
    "What happens to an open PR if its target branch is renamed?"
  ],
  "statechart": [
    "Draw the payment states and model-check concurrent cancellation and completion.",
    "畫出付款的狀態轉移圖，驗一下取消跟付款成功同時發生會怎樣。",
    "付款流程裡，取消跟退款通常算同一個狀態嗎？"
  ],
  "to-html": [
    "Checkout adds up the items, then takes the coupon off. Run to-html on that so I can share it.",
    "結帳會先加總小計，再扣掉折價券。用 to-html 把這段說明整理給同事看。",
    "Checkout adds up the items, then takes the coupon off. Package that as one HTML page I can share."
  ]
}

// A second negative in the other language, close enough to test false activations.
const near = (prompt: string) => ({ group: 'negative' as const, variant: 'near', prompt })
export const extraRequests: Record<string, { group: 'en' | 'zh' | 'negative', variant: string, prompt: string }[]> = {
  'babysit-pr': [near('PR 的檢查卡在 pending 和 queued 有什麼不同？')],
  council: [near('把這兩份現成的模型審查意見整理成一份差異清單。')],
  'diagnose-locally': [near('在錯誤回報表裡，「重現步驟」和「預期結果」各要寫什麼？')],
  eval: [
    { group: 'en', variant: 'short', prompt: 'run the eval' },
    { group: 'zh', variant: 'mixed', prompt: '幫我跑一次 Eval' },
    near('Evaluate whether SQLite fits a personal budget tracker.')
  ],
  'estack-guide': [near('How do teams usually introduce a new command-line tool to colleagues?')],
  explain: [near('技術手冊裡的架構圖和循序圖各適合用在哪裡？')],
  'factory': [
    { group: 'zh', variant: 'redesign', prompt: '開啟 Factory Mode。請重新設計購物車，讓我先選版面，再把選定的版本做完。' },
    { group: 'en', variant: 'local-fix', prompt: 'Use Factory. Fix the disappearing coupon locally. Keep the patch here.' },
    { group: 'zh', variant: 'experiment', prompt: '用 Factory 試試看把金額換成整數分，能不能避免目前的誤差？' },
    near('Write a support reply acknowledging a duplicate discount report.')
  ],
  'setup-pr': [near('PR 範本和 CI 工作流程分別負責什麼？')],
  'file-pr': [near('Polish this PR title for me: “Fix lost discounts after reopening a cart”.')],
  'interrogate': [near('審查清單上的「反例」是什麼意思？')],
  'leaving-pr-comments': [near('How does GitHub distinguish a resolved conversation from an outdated one?')],
  prototype: [near('Write a usability interview script for testing two existing checkout prototypes.')],
  'prove-it': [near('測試報告裡的覆蓋率和通過率有什麼不同？')],
  'catch-up': [
    { group: 'en', variant: 'progress', prompt: 'Quick recap of what finished while I was away?' },
    { group: 'zh', variant: 'thread', prompt: '幫我回顧這段對話，看看主線是不是已經有別人解決這件事了。' },
    { group: 'zh', variant: 'recall', prompt: '整理這個專案最近幾段對話裡試過哪些音訊同步方案。' },
    { group: 'en', variant: 'resume', prompt: 'Pick up the unfinished work from our last session and finish it locally.' },
    near('Draft a blank weekly team update template.')
  ],
  'review-loop': [near('請把這兩輪審查的重複意見合併成一份待辦清單。')],
  'architect': [near('What does structural typing mean in TypeScript?')],
  ship: [near('幫我草擬新結帳功能的發版公告，方便貼到 Slack。')],
  statechart: [near('What is the difference between a status code and a state?')],
  // to-html loads only by name, so both negatives ask for a page without naming it.
  'to-html': [near('結帳會先加總小計，再扣掉折價券。把上面說明做成網頁。')]
}
