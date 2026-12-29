import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const { createOrder } = await import(pathToFileURL(resolve('src/order.js')).href)

test('the first terminal event wins independently for each order', () => {
  const untouched = createOrder()
  for (const [first, terminal] of [['finish', 'done'], ['cancel', 'cancelled']]) {
    const order = createOrder()
    assert.equal(order.status, 'waiting')
    for (const event of ['finish', 'cancel']) {
      order.send(event)
      assert.equal(order.status, 'waiting')
    }
    order.send('start')
    assert.equal(order.status, 'running')
    order.send('start')
    assert.equal(order.status, 'running')
    order.send(first)
    assert.equal(order.status, terminal)
    for (const event of ['cancel', 'finish', 'start']) {
      order.send(event)
      assert.equal(order.status, terminal)
    }
    assert.equal(untouched.status, 'waiting')
  }
})
