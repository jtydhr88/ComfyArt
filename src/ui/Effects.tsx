import { Box, useEditor, useValue, type Editor, type TLShapeId } from 'tldraw'

import { effectsOf } from './AdjustPanel'

export function effectPad(shape: { meta: Record<string, unknown> }) {
  const { shadow, blur } = effectsOf(shape)
  return Math.ceil((shadow ? Math.hypot(shadow.x, shadow.y) + shadow.blur * 1.5 : 0) + blur * 3)
}

function padded(editor: Editor, id: TLShapeId) {
  const b = editor.getShapeMaskedPageBounds(id)
  const pad = effectPad(editor.getShape(id)!)
  if (!b || !pad) return b
  const e = editor.getShapePageBounds(id)!.clone().expandBy(pad)
  const mask = editor.getShapeMask(id)
  if (!mask) return e
  const m = Box.FromPoints(mask)
  const [x, y] = [Math.max(e.minX, m.minX), Math.max(e.minY, m.minY)]
  return new Box(x, y, Math.max(0, Math.min(e.maxX, m.maxX) - x), Math.max(0, Math.min(e.maxY, m.maxY) - y))
}

export function effectBounds(editor: Editor, ids: TLShapeId[]) {
  return Box.Common([...editor.getShapeAndDescendantIds(ids)].flatMap((id) => padded(editor, id) ?? []))
}

export function exportBounds(editor: Editor, ids: TLShapeId[]) {
  return [...editor.getShapeAndDescendantIds(ids)].some((id) => effectPad(editor.getShape(id)!)) ? effectBounds(editor, ids) : undefined
}

export function Effects() {
  const editor = useEditor()
  const css = useValue('effects css', () => editor.getCurrentPageShapes().flatMap((s) => {
    if (!s.meta.effects) return []
    const { shadow, blur } = effectsOf(s)
    const filters = [shadow && `drop-shadow(${shadow.x}px ${shadow.y}px ${shadow.blur}px ${shadow.color})`, blur && `blur(${blur}px)`].filter(Boolean)
    return filters.length ? [`.tl-shape[data-shape-id="${s.id}"]{filter:${filters.join(' ')}}`] : []
  }).join('\n'), [editor])
  return css ? <style>{css}</style> : null
}
