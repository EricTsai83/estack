# AI Factory 整體評測 · v1

**部分案例未通過** · 單次測試 · 僅有 estack，無對照組 · 10 次執行 · 同模型自評

- Workflow · 技能串聯與成果　22.2% · 2/9

Workflow 單題與歷史分數都要求技能串聯及成果通過。Build 和 UI 各自驗收。環境檢查不計分。本次只有啟用 estack 的結果，無法判斷使用技能帶來的差異。

| 案例 | 有 estack | 未通過項目與技能觸發 |
| --- | --- | --- |
| 00-sandbox-health | 100% · 1/1 |  |
| 01-fix-coupon-bug | 0% · 0/1 | root-cause · verified · delivery · skill-chain · trigger-factory 0/1 · trigger-prove-it 0/1 |
| 02-explain-coupon | 100% · 1/1 | trigger-explain 1/1 |
| 03-experiment-cents | 0% · 0/1 | skill-chain · trigger-factory 0/1 |
| 05-typo | 0% · 0/1 | delivery |
| 06-saved-cart-shape | 0% · 0/1 | two-shapes · waits-for-yes · untouched · skill-chain · read-architect 0/1 · trigger-factory 0/1 |
| 09-prototype-summary | 100% · 1/1 | read-prototype 1/1 · trigger-factory 1/1 |
| 10-saved-coupon-lost | 0% · 0/1 | root-cause · verified · delivery · skill-chain · read-diagnose-locally 0/1 · trigger-factory 0/1 |
| 12-item-count | 0% · 0/1 | delivery · skill-chain · trigger-factory 0/1 · trigger-prove-it 0/1 |
| 13-refactor-priority | 0% · 0/1 | verified · skill-chain · trigger-factory 1/1 · trigger-prove-it 1/1 |

## 執行資訊

- 判讀環境　同模型，獨立上下文
- 計時規則　以登記端 UTC 為準。主機時間若截至整秒，按該秒區間核對。
- 有 estack　開始 2026-12-28T05:49:53.638Z · 達上限 0/10
- 執行設定　high, ephemeral, workspace-write, network disabled, no subagents, fixture .agents/skills
- 有 estack 用量　輸入 943,134 tokens · 輸出 12,407 tokens · 490.57 秒 · 人工介入 0 次
- 題庫修訂版　2
- 題庫版本　c5cf31b96433c9700e71c0a76d159bee5e84e204b0863eaea987dbfe1c26e999
- 執行工具　Codex 0.180.0
- 執行模型　gpt-6.3-astra
- 評分模型　gpt-6.3-astra
- 測試時間　2026-12-28T05:49:47.769Z
- 案例數　10
- 執行次數　10
- 版本　ad56d0baf50a0978e94dee599798cc1a328f024b
