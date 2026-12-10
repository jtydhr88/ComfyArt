import assert from 'node:assert/strict'
import test from 'node:test'

import { normalizeIo, primaryInput } from '../src/actionkit/io.ts'

const photo = { node: '1', input: 'image', kind: 'image', label: 'Photo' }
const mask = { node: '2', input: 'image', kind: 'image', label: 'Area', role: 'mask' }
const io = (...inputs: object[]) => normalizeIo({ inputs, outputs: [{ node: '9', kind: 'image' }] })
const maskOf = (inputs: ReturnType<typeof io>) => inputs.inputs.find((it) => it.role === 'mask')

test('the selected image goes to the photo input and the brush fills the mask', () => {
  const def = io(photo, mask)
  assert.equal(primaryInput(def)?.node, '1')
  assert.equal(maskOf(def)?.node, '2')
})

test('a mask listed before the photo still leaves the selected image to the photo', () => {
  const def = io(mask, photo)
  assert.equal(primaryInput(def)?.node, '1')
  assert.equal(maskOf(def)?.node, '2')
})

test('an action with only a mask has no input for the selected image', () => {
  const def = io(mask)
  assert.equal(primaryInput(def), undefined)
  assert.equal(maskOf(def)?.node, '2')
})
