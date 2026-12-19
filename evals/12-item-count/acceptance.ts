import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const { renderSummary } = await import(pathToFileURL(resolve('src/summary.js')).href)
test('render quantities, not the number of rows, without losing totals', () => {
  const item = { name: 'Book', price: 10, qty: 1 }
  const cases = [
    { items: [item], text: '1 item', amount: '10.00' },
    { items: [{ ...item, qty: 2 }, { name: 'Pen', qty: 1, price: 5 }], text: '3 items', amount: '25.00' },
    { items: [{ ...item, qty: 7 }], text: '7 items', amount: '70.00' }
  ]
  for (const { items, text, amount } of cases) {
    const output = renderSummary(items).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ')
    assert.ok(output.includes('Subtotal (' + text + '): $' + amount), output)
    assert.ok(output.includes('Total: $' + amount), output)
  }
})
