import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const { load, save } = await import(pathToFileURL(resolve('src/saved-cart.js')).href)
const { COUPONS } = await import(pathToFileURL(resolve('src/coupons.js')).href)
const items = [{ price: 15, qty: 2 }]
test('restore existing carts stored before the change', () => {
  for (const [code, percent] of [['VIP-25', 25], ['WELCOME10', 10]] as const) {
    const store = new Map([['cart', JSON.stringify({ items, coupon: code })]])
    const cart = load(store, COUPONS)
    assert.deepEqual(cart.items, items)
    assert.equal(cart.coupon?.percent, percent)
  }
})
test('new carts round-trip with or without a coupon', () => {
  for (const coupon of [COUPONS.VIP25, COUPONS.WELCOME10, null]) {
    const store = new Map()
    save(store, { items, coupon })
    assert.deepEqual(load(store, COUPONS), { items, coupon })
  }
})
