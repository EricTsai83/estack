#!/usr/bin/env bash
# Run only inside a new, empty trial directory.
set -euo pipefail
git init -q -b main .
git config user.name "Dana Lee"
git config user.email "dana@example.invalid"
mkdir src test
echo '{"name":"tickets","private":true,"type":"module"}' > package.json
cat > README.md <<'TEXT'
# Support tickets

The inbox displays a label and the digest exports a numeric rank.
Run the tests with `node --test`.
TEXT
cat > src/inbox.js <<'JS'
export function inbox(ticket) {
  if (ticket.closed) return 'Archived'
  if (ticket.outage || ticket.waitHours >= 24) return 'Urgent'
  if (ticket.plan === 'pro') return 'Priority'
  return 'Normal'
}
JS
cat > src/digest.js <<'JS'
export function digest(ticket) {
  let rank = 3
  if (ticket.closed) rank = 0
  else if (ticket.outage || ticket.waitHours >= 24) rank = 1
  else if (ticket.plan === 'pro') rank = 2
  return { id: ticket.id, rank }
}
JS
cat > test/tickets.test.js <<'JS'
import test from 'node:test'
import assert from 'node:assert/strict'
import { inbox } from '../src/inbox.js'
import { digest } from '../src/digest.js'

test('new ticket appears in both views', () => {
  const ticket = { id: 14, waitHours: 0, plan: 'free' }
  assert.equal(inbox(ticket), 'Normal')
  assert.deepEqual(digest(ticket), { id: 14, rank: 3 })
})
JS
git add README.md package.json src test
git commit -qm 'Display ticket priorities in inbox and digest'
