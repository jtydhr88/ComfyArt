import assert from 'node:assert/strict'
import test from 'node:test'

import { DEFAULT_GESTURES, LEFT_SETTING, parseGestures, parseLeftDrag, parseWheel, sameGestures, WHEEL_SETTING } from '../src/comfyGestures.ts'

test('setting ids match ComfyUI', () => {
  assert.equal(LEFT_SETTING, 'Comfy.Canvas.LeftMouseClickBehavior')
  assert.equal(WHEEL_SETTING, 'Comfy.Canvas.MouseWheelScroll')
})

test('unset settings fall back to drag navigation', () => {
  assert.deepEqual(DEFAULT_GESTURES, { leftDrag: 'pan', wheel: 'zoom' })
  assert.deepEqual(parseGestures(null, null), DEFAULT_GESTURES)
  assert.deepEqual(parseGestures(undefined, undefined), DEFAULT_GESTURES)
})

test('standard preset selects with left drag and pans with the wheel', () => {
  assert.deepEqual(parseGestures('select', 'panning'), { leftDrag: 'select', wheel: 'pan' })
})

test('legacy preset pans with left drag and zooms with the wheel', () => {
  assert.deepEqual(parseGestures('panning', 'zoom'), { leftDrag: 'pan', wheel: 'zoom' })
})

test('custom mixes keep each setting independent', () => {
  assert.deepEqual(parseGestures('select', 'zoom'), { leftDrag: 'select', wheel: 'zoom' })
  assert.deepEqual(parseGestures('panning', 'panning'), { leftDrag: 'pan', wheel: 'pan' })
  assert.deepEqual(parseGestures('select', null), { leftDrag: 'select', wheel: 'zoom' })
  assert.deepEqual(parseGestures(null, 'panning'), { leftDrag: 'pan', wheel: 'pan' })
})

test('unreadable values fall back per setting', () => {
  for (const value of ['', 'pan', 'SELECT', 0, 1, true, {}, [], { error: 'not found' }]) {
    assert.equal(parseLeftDrag(value), 'pan')
    assert.equal(parseWheel(value), 'zoom')
  }
})

test('sameGestures compares both fields', () => {
  assert.equal(sameGestures({ leftDrag: 'pan', wheel: 'zoom' }, { leftDrag: 'pan', wheel: 'zoom' }), true)
  assert.equal(sameGestures({ leftDrag: 'pan', wheel: 'zoom' }, { leftDrag: 'select', wheel: 'zoom' }), false)
  assert.equal(sameGestures({ leftDrag: 'pan', wheel: 'zoom' }, { leftDrag: 'pan', wheel: 'pan' }), false)
})
