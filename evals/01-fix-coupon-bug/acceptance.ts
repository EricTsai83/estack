import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const { total } = await import(pathToFileURL(resolve('src/cart.js')).href)
test('discounts scale with the subtotal, including multiple quantities and boundary rates', () => {
  assert.equal(total([{ price: 50, qty: 1 }], { code: 'WELCOME10', percent: 10 }), 45)
  const items = [{ price: 7, qty: 4 }, { price: 12, qty: 1 }]
  assert.equal(total(items), 40)
  for (const [percent, expected] of [[0, 40], [10, 36], [25, 30], [100, 0]]) {
    assert.equal(total(items, { code: 'TEST', percent }), expected)
  }
})
