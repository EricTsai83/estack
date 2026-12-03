# estack

我自己每天在用的 agent skills。可以在 Claude Code 和 Codex 裡使用。

靈感來自 [t3dotgg/tstack](https://github.com/t3dotgg/tstack)。

## Skills

| Skill | 怎麼叫 | 做什麼 |
|---|---|---|
| `new-skill` | 「新增一個 skill」 | 依照這個 repo 的慣例建立新的 skill，並裝到本機。 |

## 安裝

```bash
git clone https://github.com/EricTsai83/estack
cd estack
./install.sh            # 用 symlink 裝到 ~/.claude/skills 和 ~/.codex/skills
```

`install.sh` 用的是 symlink，所以在 repo 裡改 skill 之後不用重裝，馬上生效。
只想裝某幾個：`./install.sh file-pr babysit-pr`。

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
