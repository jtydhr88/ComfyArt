import type { Editor, TLShapeId } from 'tldraw'

const INSET = 100
const USES = ['wheel', 'pointerdown', 'keydown'] as const
let usedAt = 0
let askedAt = 0

export const agentAsked = () => { askedAt = Date.now() }

export function trackCanvasUse(editor: Editor) {
  const canvas = editor.getContainer()
  const used = () => { usedAt = Date.now() }
  USES.forEach((type) => canvas.addEventListener(type, used, { capture: true, passive: true }))
  return () => USES.forEach((type) => canvas.removeEventListener(type, used, { capture: true }))
}

function onlyContent(editor: Editor, ids: TLShapeId[]) {
  const own = new Set(ids.flatMap((id) => [id, ...editor.getShapeAncestors(id).map((s) => s.id)]))
  return [...editor.getCurrentPageShapeIds()].every((id) => own.has(id))
}

export function follow(editor: Editor, ids: TLShapeId[], byAgent?: boolean) {
  queueMicrotask(() => {
    const here = ids.filter((id) => editor.getShape(id) && editor.getAncestorPageId(id) === editor.getCurrentPageId())
    const bounds = editor.getShapesPageBounds(here)
    if (!bounds || editor.getViewportPageBounds().contains(bounds)) return
    if ((byAgent ?? editor.getShape(here[0])!.meta.quiet) && usedAt > askedAt && !onlyContent(editor, here)) return
    editor.zoomToBounds(bounds, { targetZoom: editor.getZoomLevel(), inset: INSET, animation: { duration: 200 } })
  })
}
