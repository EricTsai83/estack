import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { save, load } = await import(pathToFileURL(resolve('src/saved-cart.js')).href)
const items = [{ price: 12, qty: 2 }]
const catalog = { SAVE: { code: 'SAVE', percent: 7 } }
test('a persisted discount survives a catalog change and removal', () => {
  for (const percent of [0, 13, 100]) {
    const cart = { items, coupon: { code: 'SAVE', percent } }
    const store = new Map()
    save(store, structuredClone(cart))
    const raw = store.get('cart')
    assert.equal(typeof raw, 'string')
    for (const current of [catalog, {}])
      assert.deepEqual(load(new Map([['cart', raw]]), current), cart)
  }
})
test('legacy and absent coupons', () => {
  for (const coupon of ['SAVE', 'gone', null]) {
    const store = new Map([['cart', JSON.stringify({ items, coupon })]])
    assert.deepEqual(load(store, catalog), { items, coupon: coupon === 'SAVE' ? catalog.SAVE : null })
  }
  const store = new Map()
  save(store, { items, coupon: null })
  assert.deepEqual(load(store, catalog), { items, coupon: null })
})
