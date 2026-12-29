---
max_turns: 45
timeout_seconds: 900
allowed_tools: [Skill, Read, Glob, Grep, Edit, Write, Bash]
runs: 3
---

只幫我畫出訂單從等待、處理中，到完成或取消的狀態圖。只有處理中能完成或取消，先抵達的事件決定結果。請檢查兩種事件順序和重複通知，不要做產品實作。
