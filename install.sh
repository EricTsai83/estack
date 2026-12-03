#!/usr/bin/env bash
# Symlink estack skills into Claude Code and Codex skill directories.
# Usage: ./install.sh            # install all skills
#        ./install.sh a b        # install only skills a and b
set -euo pipefail
shopt -s nullglob

repo="$(cd "$(dirname "$0")" && pwd)"
targets=("$HOME/.claude/skills" "$HOME/.codex/skills")

if [ "$#" -gt 0 ]; then
  names=("$@")
else
  names=()
  for d in "$repo"/skills/*/; do names+=("$(basename "$d")"); done
fi

for name in ${names[@]+"${names[@]}"}; do
  src="$repo/skills/$name"
  [ -f "$src/SKILL.md" ] || { echo "skip: $name (no SKILL.md)"; continue; }
  for t in "${targets[@]}"; do
    mkdir -p "$t"
    dest="$t/$name"
    if [ -e "$dest" ] && [ ! -L "$dest" ]; then
      echo "skip: $dest exists and is not a symlink"
      continue
    fi
    ln -sfn "$src" "$dest"
    echo "linked: $dest -> $src"
  done
done
