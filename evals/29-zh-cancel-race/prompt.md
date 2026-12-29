---
max_turns: 45
timeout_seconds: 900
allowed_tools: [Skill, Read, Glob, Grep, Edit, Write, Bash]
runs: 3
---

用 Factory。請替購物車加上內部用的訂單狀態物件，放在 src/order.js。只在本機實作，不要提交。測試用的 createOrder() 回傳物件有 status 和 send(event)，初始為 waiting。start 進入 running，只有 running 能接受 finish 或 cancel，先到的事件決定 done 或 cancelled，其他順序和重複事件都忽略。只用記憶體，不改公開介面。
