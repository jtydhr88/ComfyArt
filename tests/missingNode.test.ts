import assert from 'node:assert/strict'
import test from 'node:test'

import { mergeErrors, missingNode } from '../src/missingNode.ts'

const body = { error: { type: 'missing_node_type', message: "Node '@voice' not found.", extra_info: { node_id: '1', class_type: 'SomeSpeaker', node_title: '@voice' } } }

test('a missing node is named with the pack its workflow gives', () => {
  assert.deepEqual(missingNode(body, { 1: { _meta: { pack: 'some-pack' } } }), { node: 'SomeSpeaker', pack: 'some-pack' })
  assert.deepEqual(missingNode(body, { 1: {} }), { node: 'SomeSpeaker', pack: undefined })
  assert.equal(missingNode({ error: { type: 'prompt_no_outputs' } }, {}), null)
})

test('the same error of several generations is told once', () => {
  const done = { id: 'c', status: 'done' }
  assert.deepEqual(mergeErrors([{ id: 'a', status: 'error', error: 'x' }, done, { id: 'b', status: 'error', error: 'x' }]), [done, { ids: ['a', 'b'], status: 'error', error: 'x' }])
})
