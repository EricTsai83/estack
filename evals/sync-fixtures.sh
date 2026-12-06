#!/usr/bin/env bash
# The eval runner only runs a scaffold script inside the case's own folder.
# _fixtures/cart.sh is the one source; this copies it into every case that uses it.
set -euo pipefail
cd "$(dirname "$0")"
for c in [0-9]*/; do
  if grep -q 'scaffold_script: scaffold.sh' "$c/case.yaml"; then
    cp _fixtures/cart.sh "$c/scaffold.sh"
  fi
done
