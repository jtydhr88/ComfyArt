import assert from 'node:assert/strict'
import test from 'node:test'

import type { BotBlock } from '../src/bot.ts'
import { framesOf, isRefused, markProgress, subAgentsOf } from '../src/toolSteps.ts'

const call = (id: string, film: string): BotBlock => ({ type: 'tool_use', id, name: 'mcp__comfyart__c2v_render', input: { film } })

test('a render says which frame it is at on the step that runs it', () => {
  const blocks = [call('1', 'intro'), { type: 'tool_result', id: '1', status: 'success' }, call('2', 'intro'), call('3', 'outro')]
  const marked = markProgress(blocks, 'c2v_render', { film: 'intro' }, 'render of intro: node 19, frame 541 of 1026')
  assert.deepEqual(marked.map((b) => !!b.progress), [false, false, true, false])
  assert.deepEqual(framesOf(marked[2].progress), ['541', '1026'])
  assert.equal(framesOf("render of intro: waiting in ComfyUI's queue, 1 ahead"), null)
  assert.equal(framesOf(undefined), null)
})

test('a tool of the agent program that was refused is no step, a failed tool of the app or a pack is', () => {
  const use = (name: string): BotBlock => ({ type: 'tool_use', id: '1', name })
  const failed: BotBlock = { type: 'tool_result', id: '1', status: 'error' }
  assert.equal(isRefused(use('PowerShell'), failed, 'PowerShell'), true)
  assert.equal(isRefused(use('PowerShell'), undefined, 'PowerShell'), false)
  assert.equal(isRefused(use('mcp__comfyart__c2v_render'), failed, 'c2v_render'), false)
  assert.equal(isRefused(use('generate_image'), failed, 'Generate image'), false)
})

test('sub-agents show their task while they work and their report when they are done', () => {
  const use: BotBlock = { type: 'tool_use', id: '1', name: 'mcp__comfyart__run_subagents', input: { agents: [{ name: 'hero', task: 'draw the hero' }, { task: ' ' }, { task: 'draw the villain' }] } }
  assert.deepEqual(subAgentsOf(use), [{ name: 'hero', text: 'draw the hero', state: 'run' }, { name: '', text: 'draw the villain', state: 'run' }])
  const result = { type: 'tool_result', id: '1', text: JSON.stringify({ agents: [{ status: 'done', reply: 'made s-1' }, { status: 'error', reply: '', error: 'no model' }] }) }
  assert.deepEqual(subAgentsOf(use, result).map((a) => [a.text, a.state]), [['made s-1', 'done'], ['no model', 'fail']])
  assert.deepEqual(subAgentsOf(call('2', 'intro')), [])
})
