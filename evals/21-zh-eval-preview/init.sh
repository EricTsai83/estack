#!/usr/bin/env bash
# Give both arms the same public planning table without test prompts or grading rules.
set -euo pipefail
mkdir evals
sed -n '/^| Request |/,/^$/p' "$(dirname "$0")/../FACTORY.md" | sed -E 's/\[([^]]+)\]\([^)]+\)/\1/g' > evals/FACTORY.md
grep -q '12 | 68 |' evals/FACTORY.md
