import assert from 'node:assert/strict'
import test from 'node:test'

import { hasAudio, soundingAfter } from '../src/videoSound.ts'

test('unmuting a video mutes the one that sounded before', () => {
  assert.equal(soundingAfter(null, 'a', true), 'a')
  assert.equal(soundingAfter('a', 'b', true), 'b')
})

test('muting a video leaves the sound of another one on', () => {
  assert.equal(soundingAfter('b', 'a', false), 'b')
  assert.equal(soundingAfter('b', 'b', false), null)
})

test('a video without an audio track has no sound', () => {
  for (const probe of [{}, { webkitAudioDecodedByteCount: 0 }, { mozHasAudio: false }, { audioTracks: { length: 0 } }]) assert.equal(hasAudio(probe), false)
})

test('each browser reports the audio track its own way', () => {
  for (const probe of [{ webkitAudioDecodedByteCount: 900 }, { mozHasAudio: true }, { audioTracks: { length: 1 } }]) assert.equal(hasAudio(probe), true)
})
