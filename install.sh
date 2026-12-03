#!/usr/bin/env bash
# Copy selected estack skills into a project's .agents/skills folder.
# Usage: ./install.sh <project-dir> <skill> [<skill> ...]
#        ./install.sh                 # list available skills
set -euo pipefail
shopt -s nullglob

repo="$(cd "$(dirname "$0")" && pwd)"

if [ "$#" -lt 2 ]; then
  echo "Usage: ./install.sh <project-dir> <skill> [<skill> ...]"
  echo
  echo "Available skills:"
  found=0
  for d in "$repo"/skills/*/; do
    if [ -f "$d/SKILL.md" ]; then echo "  $(basename "$d")"; found=1; fi
  done
  [ "$found" -eq 1 ] || echo "  (none yet)"
  exit 1
fi

project="$1"; shift
[ -d "$project" ] || { echo "error: $project is not a directory"; exit 1; }
dest_root="$(cd "$project" && pwd)/.agents/skills"

for name in "$@"; do
  src="$repo/skills/$name"
  if [ -z "$name" ] || [ ! -f "$src/SKILL.md" ]; then
    echo "skip: $name (not found in estack)"
    continue
  fi
  mkdir -p "$dest_root"
  dest="$dest_root/$name"
  if [ -e "$dest" ]; then
    rm -rf "$dest"
    echo "updated: $dest"
  else
    echo "added: $dest"
  fi
  cp -R "$src" "$dest"
done
