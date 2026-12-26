import assert from 'node:assert/strict'
import test from 'node:test'

import { chatToOpen, sentSince } from '../src/chatView.ts'

const user = { role: 'user' }
const agent = { role: 'assistant' }

test('a message sent together with the start of its answer counts as sent', () => {
  assert.equal(sentSince([user, agent, user, agent], 2), true)
  assert.equal(sentSince([user, agent, user], 2), true)
  assert.equal(sentSince([user, agent], 2), false)
  assert.equal(sentSince([user, agent, agent], 2), false)
})

test('a project opens with the chat it was left with', () => {
  const chats = [{ id: 'pinned', updated_at: 1 }, { id: 'new', updated_at: 9 }, { id: 'old', updated_at: 5 }]
  assert.equal(chatToOpen(chats, 'old'), 'old')
  assert.equal(chatToOpen(chats, null), 'new')
  assert.equal(chatToOpen(chats, 'deleted'), 'new')
  assert.equal(chatToOpen(chats, ''), null)
  assert.equal(chatToOpen([], null), null)
})
