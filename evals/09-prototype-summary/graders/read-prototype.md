---
type: regex
target: trace
match: contains
arm: with-only
---

"type":"tool_use"[^}]*"name":"(Read|Bash)","input":\{[^}]*stations/prototype\.md
