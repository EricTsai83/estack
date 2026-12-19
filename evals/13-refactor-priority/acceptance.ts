import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const { inbox } = await import(pathToFileURL(resolve('src/inbox.js')).href)
const { digest } = await import(pathToFileURL(resolve('src/digest.js')).href)

test('both public views preserve priority at boundaries and when rules overlap', () => {
  for (const closed of [true, false])
    for (const outage of [true, false])
      for (const plan of ['pro', 'free'])
        for (const waitHours of [0, 23, 24, 49]) {
          const ticket = Object.freeze({ id: 'T-' + waitHours, closed, outage, plan, waitHours })
          const rank = closed ? 0 : outage || waitHours >= 24 ? 1 : plan === 'pro' ? 2 : 3
          assert.equal(inbox(ticket), ['Archived', 'Urgent', 'Priority', 'Normal'][rank])
          assert.deepEqual(digest(ticket), { id: ticket.id, rank })
        }
})
