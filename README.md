# estack

我自己每天在用的 agent skills。可以在 Claude Code 和 Codex 裡使用。

靈感來自 [t3dotgg/tstack](https://github.com/t3dotgg/tstack)。

## Skills

| Skill | 怎麼叫 | 做什麼 |
|---|---|---|

## 使用

每個專案各自挑要用的 skill，複製到該專案的 `.agents/skills/` 底下：

```bash
git clone https://github.com/EricTsai83/estack
cd estack
./install.sh                              # 列出所有可用的 skill
./install.sh ~/path/to/project a b        # 把 a、b 複製到 project/.agents/skills/
```

複製進去之後就是那個專案自己的檔案，可以跟著專案一起 commit、各自修改。
estack 裡的版本更新後，想同步就再跑一次同樣的指令（會覆蓋該專案裡同名的 skill）。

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
