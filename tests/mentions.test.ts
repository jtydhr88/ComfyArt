import assert from 'node:assert/strict'
import test from 'node:test'

import { expandMentions, normalizeMentions, remapMentions, sameSlots, type RefSlots } from '../src/mentions.ts'

const slots = (image: string[], video: string[] = [], audio: string[] = []): RefSlots => ({ image, video, audio })
const natural = (kind: string, n: number) => `${kind} ${n}`

test('pasted spellings become slot tokens', () => {
  assert.equal(normalizeMentions('@图1 和 @图片2、@Image 3，@视频＃１ @audio_2'), '@image_1 和 @image_2、@image_3，@video_1 @audio_2')
  assert.equal(normalizeMentions('@图12x'), '@图12x')
})

test('tokens expand to each model family tags', () => {
  const s = slots(['a', 'b'], ['v'], ['x'])
  const text = '@image_2 dances to @audio_1 like @video_1'
  assert.equal(expandMentions(text, s, 'minimax_tags', natural), '<Picture 2> dances to <Audio 2> like <Video 1>')
  assert.equal(expandMentions('@image_1 @image_2', s, 'qwen_tags', natural), '<image1> <image2>')
  assert.equal(expandMentions('@image_1 @image_2', s, 'flux3_tags', natural), '<ref_image_0> <ref_image_1>')
  assert.equal(expandMentions(text, s, 'natural', natural), 'image 2 dances to audio 1 like video 1')
})

test('tokens without a reference are dropped', () => {
  assert.equal(expandMentions('@image_3 here', slots(['a']), 'natural', natural), ' here')
  assert.equal(expandMentions('@图1 here', slots(['a']), 'natural', natural), 'image 1 here')
})

test('removing and reordering references renumbers the prompt', () => {
  const prev = slots(['a', 'b', 'c'])
  assert.equal(remapMentions('@image_1 with @image_3', prev, slots(['b', 'c'])), 'with @image_2')
  assert.equal(remapMentions('@image_1 with @image_3', prev, slots(['c', 'a', 'b'])), '@image_2 with @image_1')
  assert.equal(remapMentions('@image_9 stays', prev, slots(['a'])), '@image_9 stays')
})

test('slot lists compare by kind and order', () => {
  assert.ok(sameSlots(slots(['a'], ['v']), slots(['a'], ['v'])))
  assert.ok(!sameSlots(slots(['a', 'b']), slots(['b', 'a'])))
})
