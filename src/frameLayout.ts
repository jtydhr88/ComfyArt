import type { Editor, TLFrameShape, TLParentId, TLShape, TLShapeId } from 'tldraw'

import { arrangeClear, hits, PAD, type Arranged, type Point, type Rect, type Tile } from './placement'

type Sizing = 'fixed' | 'hug'
export const sizingOf = (frame: TLFrameShape, axis: 'w' | 'h') => ((frame.meta[axis === 'w' ? 'wMode' : 'hMode'] as Sizing | undefined) ?? 'fixed')
export const isAuto = (frame: TLShape) => frame.meta.layout === 'auto'

export function boxesIn(editor: Editor, parentId: TLParentId, except?: TLShapeId): Rect[] {
  return editor.getSortedChildIdsForParent(parentId).filter((id) => id !== except).flatMap((id) => editor.getShapePageBounds(id) ?? [])
}

export function autoFrame(editor: Editor, parentId: TLParentId): TLFrameShape | null {
  const parent = editor.getShape(parentId as TLShapeId)
  return parent?.type === 'frame' && isAuto(parent) ? parent as TLFrameShape : null
}

function cardsAround(editor: Editor, frame: TLFrameShape, at: Rect, except?: TLShapeId): Rect[] {
  return editor.getSortedChildIdsForParent(frame.parentId).filter((id) => id !== frame.id && id !== except)
    .flatMap((id) => editor.getShapePageBounds(id) ?? []).filter((b) => !hits(at, b, 0))
}

export function arrangeFrame(editor: Editor, frame: TLFrameShape, added: Tile[] = [], except?: TLShapeId): Arranged {
  const at = editor.getShapePageBounds(frame.id)!
  const tiles = editor.getSortedChildIdsForParent(frame.id).filter((id) => id !== except).map((id): Tile => {
    const { x, y, w, h } = editor.getShapePageBounds(id)!
    return { id, x, y, w, h, beside: editor.getShape(id)!.meta.beside as string | undefined }
  })
  return arrangeClear([...tiles, ...added], [at.x, at.y], cardsAround(editor, frame, at, except), sizingOf(frame, 'w') === 'fixed' ? frame.props.w : undefined)
}

export function roomInFrame(editor: Editor, frame: TLFrameShape, sizes: [number, number][], [x, y]: Point, except?: TLShapeId, beside?: string): Rect | null {
  const at = editor.getShapePageBounds(frame.id)!
  if (!isAuto(frame)) {
    const box = { x: at.x, y: at.y, w: Math.max(at.w, ...sizes.map(([w]) => w + PAD)), h: at.h + Math.max(...sizes.map(([, h]) => h)) + PAD }
    return cardsAround(editor, frame, at, except).some((b) => hits(box, b, 0)) ? null : box
  }
  const added = sizes.map(([w, h], i) => ({ id: `new-${i}`, x: x + i, y, w, h, beside }))
  const { w, h, clear } = arrangeFrame(editor, frame, added, except)
  return clear ? { x: at.x, y: at.y, w, h } : null
}
