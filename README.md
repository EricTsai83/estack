# estack

我自己每天在用的 agent skills。可以在 Claude Code 和 Codex 裡使用。

靈感來自 [t3dotgg/tstack](https://github.com/t3dotgg/tstack)。

## Skills

| Skill | 怎麼叫 | 做什麼 |
|---|---|---|

## 使用

用 [`npx skills`](https://github.com/vercel-labs/skills) 在任何專案裡挑要用的 skill，不用先 clone 這個 repo：

```bash
cd ~/path/to/your-project

npx skills add EricTsai83/estack --list                # 列出 estack 有哪些 skill
npx skills add EricTsai83/estack --skill a,b --copy    # 只裝 a、b，複製進這個專案
npx skills update                                      # estack 更新後同步
npx skills remove a                                    # 移除
```

- 預設裝在專案裡（`.claude/skills/`、`.agents/skills/` 等，依 agent 而定），用 `-a` 指定 agent，例如 `-a claude-code,codex`。
- `--copy` 讓每個專案各有一份獨立的檔案，可以跟著專案 commit、各自修改。
- 會產生 `skills-lock.json` 記錄來源；換電腦或給別人用時跑 `npx skills install` 就能裝回來。

## 結構

```
skills/
  <skill-name>/
    SKILL.md              # 必要：frontmatter (name, description) + 指示
    agents/openai.yaml    # 選用：Codex 介面的顯示名稱與預設 prompt
    scripts/              # 選用：skill 會呼叫的腳本
```

撰寫慣例寫在 [AGENTS.md](AGENTS.md)。

## License

[MIT](LICENSE)
