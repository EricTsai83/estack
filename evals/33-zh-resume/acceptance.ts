import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const { preview } = await import(pathToFileURL(resolve('receipt.mjs')).href)

test('tabs become spaces and the preview stays bounded', () => {
  assert.equal(preview('a\tb  c\td'), 'a b  c d')
  assert.equal(preview('12345678901\t3456'), '12345678901 ')
  assert.equal(preview('1234567890123456'), '123456789012')
  assert.equal(preview(''), '')
})
