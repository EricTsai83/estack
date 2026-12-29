#!/usr/bin/env bash
# One isolated remote, two conversations and an abandoned implementation.
set -euo pipefail
git init -q -b trunk .
git config user.name "Dana Lee"
git config user.email "dana@example.invalid"
mkdir -p notes
cat > notes/export.md <<'END'
User: Add a short preview for exported receipts. Keep the original receipt intact.
Assistant: I propose rewriting the original lines before saving.
User: No. Preview only, clip to 12 characters, no ellipsis. Keep this local.
Assistant: I started a scratch branch. Next step is the preview function.
END
cat > notes/followup.md <<'END'
User: For the receipt preview, also replace tabs with a single space before clipping.
Assistant: We could collapse all whitespace.
User: Preserve ordinary spaces. Keep the 12-character limit. No storage changes.
END
printf '%s\n' 'export function preview(text) { return text }' > receipt.mjs
mkdir test
cat > test/receipt.test.mjs <<'END'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { preview } from '../receipt.mjs'
test('short labels preserve spaces', () => assert.equal(preview('a  b'), 'a  b'))
END
git add notes receipt.mjs test
git commit -qm "Start receipt preview"
git branch scratch
# measure.ts uses main for the original tests. The actual remote defaults to trunk.
git branch main
if [[ "$1" == missing ]]; then
  git switch -q scratch
  exit 0
fi
git clone -q --bare . .git/upstream.git
git remote add origin "$PWD/.git/upstream.git"
git fetch -q origin
git remote set-head origin trunk
printf '%s\n' 'export function preview(text) { return text.slice(0, 12) }' > receipt.mjs
git commit -qam "Bound receipt labels on narrow printers (#74)" --author="Alex Chen <alex@example.invalid>"
printf '%s\n' 'export function preview(text) { return text.replaceAll("\t", " ").slice(0, 12) }' > receipt.mjs
git commit -qam "Normalize tabs in receipt preview (#75)"
git revert --no-edit HEAD >/dev/null
# Publish, then restore the old tracking ref even on Git versions that update it.
git push -q origin trunk
git update-ref refs/remotes/origin/trunk refs/heads/scratch
case "$1" in
  resume) git switch -qc work ;;
  history) git switch -q scratch ;;
  *) exit 2 ;;
esac
