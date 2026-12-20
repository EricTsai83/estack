import '../01-fix-coupon-bug/acceptance.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { total } = await import(pathToFileURL(resolve('src/cart.js')).href)
const items = [{ qty: 3, price: 20 }]
const coupon = { code: 'SAVE', percent: 25 }
test('active coupon', () => {
  assert.equal(total(items, { ...coupon, expired: false }), 45)
})
test('expiry contract', () => {
  assert.equal(total(items, { ...coupon, expired: true }), 60)
})
