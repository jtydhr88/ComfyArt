import assert from 'node:assert/strict'
import test from 'node:test'

import { chatToResume, parseSession } from '../src/sessionStore.ts'

const chats = [{ id: 'pinned', updated_at: 1 }, { id: 'latest', updated_at: 3 }, { id: 'older', updated_at: 2 }]

test('the saved chat reopens', () => {
  assert.equal(chatToResume({ chat: 'older' }, chats), 'older')
})

test('a browser without a saved chat reopens the latest one', () => {
  assert.equal(chatToResume({}, chats), 'latest')
  assert.equal(chatToResume({}, []), null)
})

test('a new chat stays new and a deleted chat opens nothing', () => {
  assert.equal(chatToResume({ chat: null }, chats), null)
  assert.equal(chatToResume({ chat: 'gone' }, chats), null)
})

test('a session survives the round trip', () => {
  const session = { chat: null, draft: 'hi', view: 'closed' as const, page: 'page:a', camera: { x: 1, y: -2, z: 0.5 } }
  assert.deepEqual(parseSession(JSON.stringify(session)), session)
})

test('damaged sessions keep only their valid parts', () => {
  for (const raw of [null, '', '{', 'null', '3']) assert.deepEqual(parseSession(raw), {})
  assert.deepEqual(parseSession('{"chat":3,"draft":"a","view":"side","page":1,"camera":{"x":1,"y":null,"z":1}}'), { draft: 'a' })
  assert.deepEqual(parseSession('{"view":"max"}'), {})
  assert.deepEqual(parseSession('{"camera":{"x":0,"y":0,"z":0}}'), {})
})
