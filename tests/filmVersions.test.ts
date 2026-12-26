import assert from 'node:assert/strict'
import test from 'node:test'

import { newestVersion } from '../src/filmVersions.ts'

const film = (name: string, values = {}) => ({ film: name, title: name, workflow: {}, io: { inputs: [], outputs: [] }, values })
const card = (id: string, filmAt: number, name = 'mist', values = {}): any => ({ id, type: 'video', meta: { film: film(name, values), filmAt } })
const rendering = (id: string, placer = 'film'): any => ({ id, type: 'generator', meta: { job: { placer, extra: { film: film('mist', { title: 'typed' }) } } } })

test('the newest card of a film is the one that counts, wherever it lies among the shapes', () => {
  assert.equal(newestVersion([card('b', 20), card('a', 10), card('other', 30, 'rain')], 'mist')?.shape.id, 'b')
  assert.equal(newestVersion([card('other', 30, 'rain')], 'mist'), null)
})

test('a version the user just sent to render counts before it is a card', () => {
  assert.deepEqual(newestVersion([rendering('r'), card('a', 10)], 'mist')?.film.values, { title: 'typed' })
  assert.equal(newestVersion([rendering('r', 'action'), card('a', 10)], 'mist')?.shape.id, 'a')
})
