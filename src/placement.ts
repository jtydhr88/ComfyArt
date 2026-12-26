export interface Rect { x: number; y: number; w: number; h: number }
export type Point = [number, number]
export interface Tile extends Rect { id: string; beside?: string }
export interface Arranged { w: number; h: number; spots: Map<string, Point>; clear: boolean }

export const GAP = 40
export const PAD = 24
export const CHAT_FRAME = 1024
const CLEAR = GAP / 2
const SIDE_GAP = 32
const ROW_GAP = 100
const CLEAR_AREA = 2000
const MAX_COLS = 10

export const hits = (a: Rect, b: Rect, gap: number) => a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y

export function nearestFree(w: number, h: number, [x0, y0]: Point, taken: Rect[]): Point {
  const free = (x: number, y: number) => !taken.some((b) => hits({ x, y, w, h }, b, CLEAR))
  const byDistance = (from: number, at: number[]) => at.sort((a, b) => Math.abs(a - from) - Math.abs(b - from))
  const xs = byDistance(x0, [x0, ...taken.flatMap((b) => [b.x + b.w + GAP, b.x - GAP - w])])
  const ys = byDistance(y0, [y0, ...taken.flatMap((b) => [b.y + b.h + GAP, b.y - GAP - h])])
  let best: Point = [x0, y0]
  let distance = Infinity
  for (const x of xs) {
    if (Math.abs(x - x0) >= distance) break
    for (const y of ys) {
      const d = Math.hypot(x - x0, y - y0)
      if (d >= distance) break
      if (!free(x, y)) continue
      best = [x, y]
      distance = d
    }
  }
  return best
}

export function besideFree(w: number, h: number, source: Rect, taken: Rect[]): Point {
  const sides: Point[] = [[source.x + source.w + GAP, source.y], [source.x, source.y + source.h + GAP]]
  return sides.find(([x, y]) => !taken.some((b) => hits({ x, y, w, h }, b, CLEAR)))
    ?? nearestFree(w, h, [source.x + (source.w - w) / 2, source.y + (source.h - h) / 2], taken)
}

function spotInView(w: number, h: number, view: Rect, taken: Rect[]): Point | undefined {
  if (w >= view.w || h >= view.h) return
  const seen = taken.filter((b) => hits(b, view, 0))
  const x = seen.length ? Math.max(view.x, Math.min(...seen.map((b) => b.x))) : view.x + (view.w - w) / 2
  if (x + w > view.x + view.w) return
  let y = view.y + (view.h - h) / 2
  for (const b of seen.filter((b) => x < b.x + b.w + SIDE_GAP && x + w + SIDE_GAP > b.x).sort((a, b) => a.y - b.y)) {
    if (y + h + ROW_GAP <= b.y) break
    y = Math.max(y, b.y + b.h + ROW_GAP)
  }
  return y + h <= view.y + view.h ? [x, y] : undefined
}

export function chatFrameSpot(view: Rect, taken: Rect[], w = CHAT_FRAME, h = CHAT_FRAME): Point {
  const right = Math.max(...taken.filter((b) => b.y < Math.max(CLEAR_AREA, h) && b.y + b.h > 0).map((b) => b.x + b.w))
  return spotInView(Math.max(w, CHAT_FRAME), Math.max(h, CHAT_FRAME), view, taken) ?? [right === -Infinity ? 0 : right + CLEAR_AREA, 0]
}

function arrange(tiles: Tile[], cols: number, paired: boolean, width?: number) {
  const rows: Tile[][] = []
  for (const tile of tiles) {
    const row = rows.at(-1)
    const used = row ? row.reduce((n, r) => n + r.w + PAD, PAD) : PAD
    if (row && (width ? used + tile.w + PAD <= width : row.length < cols || (paired && tile.beside === row.at(-1)!.id))) row.push(tile)
    else rows.push([tile])
  }
  const spots = new Map<string, Point>()
  let y = PAD
  let w = width ?? 0
  for (const row of rows) {
    let x = PAD
    for (const tile of row) {
      spots.set(tile.id, [x, y])
      x += tile.w + PAD
    }
    w = width ?? Math.max(w, x)
    y += Math.max(...row.map((r) => r.h)) + PAD
  }
  return { w, h: y, spots }
}

export function arrangeClear(tiles: Tile[], [x, y]: Point, taken: Rect[], width?: number): Arranged {
  const sorted = [...tiles].sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x)
  const square = Math.ceil(Math.sqrt(tiles.length))
  const wider = Array.from({ length: Math.max(0, Math.min(tiles.length, MAX_COLS) - square) }, (_, i) => square + 1 + i)
  const narrower = Array.from({ length: Math.max(0, square - 1) }, (_, i) => square - 1 - i)
  for (const paired of [true, false]) {
    for (const cols of [square, ...wider, ...narrower]) {
      const found = arrange(sorted, cols, paired, width)
      if (!taken.some((b) => hits({ x, y, w: found.w, h: found.h }, b, CLEAR))) return { ...found, clear: true }
    }
  }
  return { ...arrange(sorted, square, true, width), clear: false }
}
