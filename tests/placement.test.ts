import assert from 'node:assert/strict'
import test from 'node:test'

import { arrangeClear, besideFree, chatFrameSpot, nearestFree, type Rect, type Tile } from '../src/placement.ts'

const card = (x: number, y: number): Rect => ({ x, y, w: 1280, h: 720 })

test('a new version goes right of its card when that is free', () => {
  assert.deepEqual(besideFree(1280, 720, card(0, 0), [card(0, 0), card(0, 744)]), [1320, 0])
})

test('a new version goes under its card when the row is full, not past the end of the row', () => {
  const row = [0, 1, 2, 3].map((i) => card(i * 1320, 0))
  assert.deepEqual(besideFree(1280, 720, row[0], row), [0, 760])
})

test('a card shut in on two sides gets the nearest place around it', () => {
  const taken = [card(0, 0), card(1320, 0), card(0, 760), card(1320, 760)]
  assert.deepEqual(besideFree(1280, 720, taken[0], taken), [0, -760])
})

test('a free place is the one nearest to the wanted point', () => {
  const [x, y] = nearestFree(680, 168, [300, 200], [{ x: 0, y: 0, w: 1000, h: 600 }, { x: 1040, y: 0, w: 4000, h: 600 }])
  assert.deepEqual([x, y], [300, -208])
  assert.deepEqual(nearestFree(680, 168, [300, 200], []), [300, 200])
})

const view: Rect = { x: 100, y: 50, w: 1600, h: 1200 }

test('the chat frame goes to the middle of an empty view', () => {
  assert.deepEqual(chatFrameSpot(view, []), [388, 138])
})

test('the chat frame stays in the view while a free area of its size is there', () => {
  assert.deepEqual(chatFrameSpot({ ...view, h: 2400 }, [{ x: 200, y: 100, w: 600, h: 800 }]), [200, 1000])
})

test('the chat frame goes well past the cards when the view has no room for it', () => {
  const cards = [card(200, 100), card(1520, 100), card(9000, 5000)]
  assert.deepEqual(chatFrameSpot(view, cards), [4800, 0])
  assert.deepEqual(chatFrameSpot({ x: 0, y: 0, w: 1200, h: 900 }, []), [0, 0])
})

const tiles = (n: number): Tile[] => Array.from({ length: n }, (_, i) => ({ id: `${i}`, x: i, y: 0, w: 1280, h: 720 }))
const lies = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('a frame grows as a square of cards while nothing stands beside it', () => {
  const { w, h, clear } = arrangeClear(tiles(3), [0, 0], [])
  assert.deepEqual([w, h, clear], [2632, 1512, true])
})

test('a frame grows to the right when a card stands under it, and down when one stands right of it', () => {
  const under = { x: 976, y: 808, w: 680, h: 168 }
  const beside = { x: 2672, y: 0, w: 400, h: 400 }
  const right = arrangeClear(tiles(3), [0, 0], [under])
  assert.deepEqual([right.w, right.h, right.clear], [3936, 768, true])
  const down = arrangeClear(tiles(5), [0, 0], [beside])
  assert.deepEqual([down.w, down.h, down.clear], [2632, 2256, true])
  assert.ok(!lies({ x: 0, y: 0, w: down.w, h: down.h }, beside))
})

test('a new version leaves the side of its card when the row has no room for it', () => {
  const pair = [{ ...tiles(1)[0] }, { id: 'v', beside: '0', x: 1281, y: 0, w: 1280, h: 720 }]
  assert.deepEqual(arrangeClear(pair, [0, 0], []).spots.get('v'), [1328, 24])
  assert.deepEqual(arrangeClear(pair, [0, 0], [{ x: 1368, y: 0, w: 400, h: 400 }]).spots.get('v'), [24, 768])
})

test('a frame shut in by cards has no room for another result', () => {
  assert.equal(arrangeClear(tiles(2), [0, 0], [{ x: 1368, y: 0, w: 400, h: 400 }, { x: 0, y: 808, w: 400, h: 400 }]).clear, false)
})

test('the first frame of a chat gets an area that holds its first card', () => {
  const beside = { x: 100, y: 50, w: 200, h: 200 }
  assert.deepEqual(chatFrameSpot({ x: 0, y: 0, w: 1520, h: 3000 }, [beside], 1328, 768), [100, 988])
  assert.deepEqual(chatFrameSpot({ x: 0, y: 0, w: 1300, h: 3000 }, [beside], 1328, 768), [2300, 0])
})
