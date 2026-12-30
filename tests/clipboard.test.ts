import assert from 'node:assert/strict'
import test from 'node:test'

import type { TLContent } from 'tldraw'

import { assetsIn, decodeContent, encodeContent } from '../src/clipboardData.ts'

const src = '/api/view?filename=a%20b.png&type=input&subfolder='
const content = {
  schema: { schemaVersion: 2, sequences: {} },
  shapes: [{ id: 'shape:a', type: 'text', props: { text: 'x </div> <b>&amp;\n中文' } }],
  rootShapeIds: ['shape:a'],
  bindings: [],
  assets: [{ id: 'asset:a', typeName: 'asset', type: 'image', props: { src } }],
} as unknown as TLContent

test('copied content survives the round trip', () => {
  assert.deepEqual(decodeContent(encodeContent(content)), content)
})

test('the payload matches the pattern tldraw reads and holds no markup of its own', () => {
  const inner = encodeContent(content).match(/<div data-tldraw[^>]*>(.*)<\/div>/)?.[1]
  assert.ok(inner)
  assert.doesNotMatch(inner, /[<>&]/)
  assert.deepEqual(JSON.parse(inner).data, content)
})

test('assets are read from both clipboard versions', () => {
  assert.deepEqual(assetsIn(JSON.stringify({ type: 'application/tldraw', version: 2, data: content })), content.assets)
  assert.deepEqual(assetsIn(JSON.stringify({ type: 'application/tldraw', version: 3, data: { assets: content.assets, otherCompressed: 'x' } })), content.assets)
})

test('anything else is not canvas content', () => {
  for (const text of ['', 'hello', '<div data-tldraw>nope</div>', '<div data-tldraw>{"type":"other","data":{"shapes":[]}}</div>', '<div data-tldraw>null</div>']) assert.equal(decodeContent(text), null)
  for (const text of ['', 'null', '{"type":"application/tldraw"}', '{"type":"application/tldraw","data":{}}']) assert.deepEqual(assetsIn(text), [])
})
