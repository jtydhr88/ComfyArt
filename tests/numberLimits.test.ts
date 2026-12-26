import assert from 'node:assert/strict'
import test from 'node:test'

import { typed } from '../src/numberLimits.ts'

test('a number past its limit becomes the limit', () => {
  assert.deepEqual(typed('500', { min: 1, max: 200, integer: true }), { text: '200', value: 200 })
  assert.deepEqual(typed('-3', { min: 0, max: 10, integer: false }), { text: '0', value: 0 })
})

test('digits on the way to a valid number stay as typed', () => {
  assert.deepEqual(typed('1', { min: 10, max: 200, integer: true }), { text: '1', value: 10 })
  assert.deepEqual(typed('12', { min: 10, max: 200, integer: true }), { text: '12', value: 12 })
  assert.deepEqual(typed('', { integer: true }), { text: '', value: null })
  assert.deepEqual(typed('-', { integer: true }), { text: '-' })
  assert.deepEqual(typed('2.50', { min: 0, max: 10, integer: false }), { text: '2.50', value: 2.5 })
})
