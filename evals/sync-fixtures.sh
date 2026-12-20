#!/usr/bin/env bash
# Run each scaffold from its original path with an empty fixture as its working directory.
# The two Eval previews read the public planning table from ../FACTORY.md.
set -euo pipefail
cd "$(dirname "$0")"
for c in [0-9]*/; do
  if grep -q 'scaffold_script: scaffold.sh' "$c/case.yaml"; then
    cp _fixtures/cart.sh "$c/scaffold.sh"
  fi
done

# Keep the same actions and grading rules in both languages.
cp 21-zh-eval-preview/init.sh 25-en-eval-preview/
cp 21-zh-eval-preview/graders/*.md 25-en-eval-preview/graders/
