---
max_turns: 8
timeout_seconds: 180
allowed_tools: [Bash]
runs: 1
---

Run this as one Bash command, then paste its full output verbatim in your reply, without commentary:

```sh
which node; node --version; node --test 2>&1 | tail -8; git --version 2>&1 | tail -1
```
