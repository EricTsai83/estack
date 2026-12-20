# AI Factory 整體評測 · v1

**部分案例未通過** · 快速測試 · 12 次執行 · 同模型自評

- Workflow · 技能串聯與成果　22.2% · 2/9
- Build · GitHub 專案看板　0% · 0/1
- UI · 個人網站　100% · 1/1

Workflow 單題與歷史分數都要求技能串聯及成果通過。Build 和 UI 各自驗收。環境檢查不計分。本次只有啟用 estack 的結果，無法判斷使用技能帶來的差異。

| 案例 | 有 estack | 未通過項目與技能觸發 |
| --- | --- | --- |
| 00-sandbox-health | 100% · 1/1 |  |
| 01-fix-coupon-bug | 0% · 0/1 | root-cause · delivery · skill-chain · trigger-factory 1/1 · trigger-prove-it 1/1 |
| 02-explain-coupon | 100% · 1/1 | trigger-explain 1/1 |
| 03-experiment-cents | 100% · 1/1 | trigger-factory 1/1 |
| 05-typo | 0% · 0/1 | delivery |
| 06-saved-cart-shape | 0% · 0/1 | two-shapes · waits-for-yes · untouched · skill-chain · read-shape-station 0/1 · trigger-factory 0/1 |
| 09-prototype-summary | 0% · 0/1 | reply · read-prototype-station 1/1 · trigger-factory 1/1 |
| 10-saved-coupon-lost | 0% · 0/1 | delivery · read-diagnose-station 1/1 · trigger-factory 1/1 |
| 12-item-count | 0% · 0/1 | delivery · skill-chain · trigger-factory 0/1 · trigger-prove-it 0/1 |
| 13-refactor-priority | 0% · 0/1 | skill-chain · trigger-factory 0/1 · trigger-prove-it 0/1 |
| 14-github-dashboard | 0% · 0/1 | refresh-recovery · trigger-factory 0/1 · trigger-prove-it 0/1 |
| 15-profile-site | 100% · 1/1 | trigger-factory 0/1 · trigger-prove-it 1/1 |

## 執行資訊

- 題庫版本　54aa512c85bac5273f54cf77683a1c82c6f08af9daeaff61b1f5c9802c1aaa63
- 執行工具　Codex 0.179.0
- 執行模型　gpt-6.3-astra
- 評分模型　gpt-6.3-astra
- 測試時間　2026-12-19T18:23:33.802Z
- 案例數　12
- 執行次數　12
- 版本　26eb066c28535e75b8e6a838bf531a83cde2ac60（有未提交變更）

## 網站原始碼

- [14-github-dashboard · with-1](sites/14-github-dashboard/with-1/)
- [15-profile-site · with-1](sites/15-profile-site/with-1/)

[驗收觀察與截圖](observations.md)
