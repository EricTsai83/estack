# estack 撰寫慣例

這個 repo 收錄可攜的 agent skills（Claude Code 與 Codex 通用）。

## 一個 skill 的組成

- `skills/<name>/SKILL.md`：資料夾名稱等於 `name`，用 kebab-case。
- Frontmatter 只放 `name` 和 `description`。`description` 要寫清楚
  「做什麼」和「什麼時候用」（觸發語句），agent 靠它決定要不要載入。
- `agents/openai.yaml`（選用）：給 Codex 的 `display_name`、`short_description`、`default_prompt`。
- `scripts/`（選用）：skill 內用相對路徑呼叫；需要的執行環境寫在 README 的 Requirements。

## 寫法

- 寫給 agent 看的指示，不是寫給人看的文件。直接、具體、短。
- 說「要做什麼、做到什麼程度算完成」，而不是列出每個步驟的細節。
- 用 BAD / GOOD 範例示範判斷標準，比抽象規則有效。
- 個人設定（模型偏好、帳號、路徑）不要寫死在 skill 裡，放在 `CLAUDE.md` / `AGENTS.md`。
- 有用到特定 harness 的工具（例如 T3 Code 的 `delegate_task`）時，寫好沒有該工具時的 fallback。
- Skill 之間可以互相呼叫，但要在 README 的表格下方註明相依關係。

## 新增或修改 skill 之後

1. 更新 README 的 Skills 表格。
2. push 之後，在某個測試專案跑 `npx skills add EricTsai83/estack --list`，確認看得到這個 skill。
