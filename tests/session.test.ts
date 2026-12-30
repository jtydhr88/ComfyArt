import assert from 'node:assert/strict'
import test from 'node:test'

import { parseSession } from '../src/sessionStore.ts'

test('a session survives the round trip', () => {
  const session = { draft: 'hi', view: 'closed' as const, page: 'page:a', camera: { x: 1, y: -2, z: 0.5 } }
  assert.deepEqual(parseSession(JSON.stringify(session)), session)
})

test('damaged sessions keep only their valid parts', () => {
  for (const raw of [null, '', '{', 'null', '3']) assert.deepEqual(parseSession(raw), {})
  assert.deepEqual(parseSession('{"draft":"a","view":"side","page":1,"camera":{"x":1,"y":null,"z":1}}'), { draft: 'a' })
  assert.deepEqual(parseSession('{"view":"max"}'), {})
  assert.deepEqual(parseSession('{"camera":{"x":0,"y":0,"z":0}}'), {})
})
