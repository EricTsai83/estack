# 自然語言觸發診斷 · 1 個技能

**全部通過** · 100% · 單組測試 · 18 次執行 · 事件紀錄判定

- 英文請求　3 / 3
- 繁中請求　3 / 3
- 直接輸入名稱　3 / 3
- 技能 ID　3 / 3
- 避免誤觸　6 / 6

正例須只載入預期技能並回傳識別文字，反例須未啟用任何技能。只測試本次工具與模型的選擇行為。通過率按執行次數計算。達上限算失敗，不能據此判斷誤觸。

| 案例 | 診斷通過率 | 未通過項目與技能觸發 |
| --- | --- | --- |
| routing-en-estack-guide | 100% · 3/3 |  |
| routing-id-estack-guide | 100% · 3/3 |  |
| routing-name-estack-guide | 100% · 3/3 |  |
| routing-negative-estack-guide | 100% · 3/3 |  |
| routing-negative-near-estack-guide | 100% · 3/3 |  |
| routing-zh-estack-guide | 100% · 3/3 |  |

## 執行資訊

- 有 estack　開始 2026-12-28T05:49:49.316Z · 達上限 0/18
- 執行設定　high, ephemeral, workspace-write, network disabled, no subagents, fixture .agents/skills, read-only marked fixture
- 有 estack 用量　輸入 306,193 tokens · 輸出 7,404 tokens · 255.04 秒 · 人工介入 0 次
- 執行工具　Codex 0.180.0
- 執行模型　gpt-6.3-astra
- 評分模型　gpt-6.3-astra
- 測試時間　2026-12-28T05:49:47.467Z
- 案例數　6
- 執行次數　18
- 版本　ad56d0baf50a0978e94dee599798cc1a328f024b
