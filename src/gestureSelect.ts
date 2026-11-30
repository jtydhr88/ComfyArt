import { Box, pointInPolygon, polygonsIntersect, SelectTool, StateNode, Vec, type Editor, type TLCancelEventInfo, type TLCompleteEventInfo, type TLKeyboardEventInfo, type TLPointerEventInfo, type TLShapeId, type TLStateNodeConstructor } from 'tldraw'

import { activeGestures } from './gestures'

const PANNING = 'panning'

const child = (id: string) => SelectTool.children().find((c) => c.id === id)!

function brushed(editor: Editor, box: Box) {
  const hits = new Set<TLShapeId>()
  const page = editor.getCurrentPageId()
  const point = editor.inputs.getCurrentPagePoint()
  for (const id of editor.getShapeIdsInsideBounds(box)) {
    const shape = editor.getShape(id)
    const bounds = editor.getShapePageBounds(id)
    if (!shape || !bounds || editor.isShapeOfType(shape, 'group') || editor.isShapeOrAncestorLocked(shape) || editor.isShapeHidden(shape)) continue
    if (!box.contains(bounds)) {
      if (editor.isShapeFrameLike(shape)) continue
      const corners = editor.getShapePageTransform(shape).clone().invert().applyToPoints(box.corners)
      const geometry = editor.getShapeGeometry(shape)
      if (!corners.some((a, i) => geometry.hitTestLineSegment(a, corners[(i + 1) % 4], 0))) continue
    }
    if (shape.parentId === page) {
      hits.add(id)
      continue
    }
    const target = editor.getOutermostSelectableShape(shape)
    const mask = editor.getShapeMask(target.id)
    if (mask && !polygonsIntersect(mask, box.corners) && !pointInPolygon(point, mask)) continue
    hits.add(target.id)
  }
  return hits
}

class PointingCanvas extends child('pointing_canvas') {
  pans = false

  override onEnter(info: TLPointerEventInfo, from: string) {
    const active = activeGestures()
    this.pans = active?.leftDrag === 'pan' && !info.accelKey
    if (!this.pans && !(active && info.altKey)) super.onEnter?.(info, from)
  }

  override onPointerMove(info: TLPointerEventInfo) {
    if (this.pans && this.editor.inputs.getIsDragging()) this.parent.transition(PANNING, info)
    else super.onPointerMove?.(info)
  }
}

class Panning extends StateNode {
  static override id = PANNING

  start = new Vec()

  override onEnter() {
    this.start = Vec.From(this.editor.getCamera())
    this.editor.setCursor({ type: 'grabbing', rotation: 0 })
    this.pan()
  }

  override onPointerMove() {
    this.pan()
  }

  override onPointerDown() {
    this.parent.transition('idle')
  }

  override onPointerUp() {
    this.parent.transition('idle')
  }

  override onComplete() {
    this.parent.transition('idle')
  }

  override onInterrupt() {
    this.parent.transition('idle')
  }

  override onCancel() {
    this.parent.transition('idle')
  }

  private pan() {
    const { editor } = this
    const delta = Vec.Sub(editor.inputs.getCurrentScreenPoint(), editor.inputs.getOriginScreenPoint()).div(editor.getZoomLevel())
    editor.setCamera(this.start.clone().add(delta), { immediate: true })
  }
}

class Brushing extends child('brushing') {
  base: TLShapeId[] | null = null

  override onEnter(info: TLPointerEventInfo, from: string) {
    this.base = activeGestures() ? this.editor.getSelectedShapeIds().slice() : null
    if (this.base) this.brush(this.base)
    else super.onEnter?.(info, from)
  }

  override onPointerMove(info: TLPointerEventInfo) {
    if (this.base) this.brush(this.base)
    else super.onPointerMove?.(info)
  }

  override onKeyDown(info: TLKeyboardEventInfo) {
    if (this.base) this.brush(this.base)
    else super.onKeyDown?.(info)
  }

  override onKeyUp(info: TLKeyboardEventInfo) {
    if (this.base) this.brush(this.base)
    else super.onKeyUp?.(info)
  }

  override onPointerUp(info: TLPointerEventInfo) {
    if (this.base) this.finish(this.base)
    else super.onPointerUp?.(info)
  }

  override onComplete(info: TLCompleteEventInfo) {
    if (this.base) this.finish(this.base)
    else super.onComplete?.(info)
  }

  override onCancel(info: TLCancelEventInfo) {
    if (!this.base) return super.onCancel?.(info)
    this.editor.setSelectedShapes(this.base)
    this.parent.transition('idle', info)
  }

  private finish(base: TLShapeId[]) {
    this.brush(base)
    this.parent.transition('idle')
  }

  private brush(base: TLShapeId[]) {
    const { editor } = this
    const box = Box.FromPoints([editor.inputs.getOriginPagePoint(), editor.inputs.getCurrentPagePoint()])
    const hits = brushed(editor, box)
    const next = editor.inputs.getAltKey() ? base.filter((id) => !hits.has(id)) : editor.inputs.getShiftKey() ? [...new Set([...base, ...hits])] : [...hits]
    const current = editor.getSelectedShapeIds()
    editor.updateInstanceState({ brush: box.toJson() })
    if (current.length !== next.length || next.some((id) => !current.includes(id))) editor.setSelectedShapes(next)
  }
}

export class GestureSelectTool extends SelectTool {
  static override children(): TLStateNodeConstructor[] {
    return [...SelectTool.children().map((c) => (c.id === 'pointing_canvas' ? PointingCanvas : c.id === 'brushing' ? Brushing : c)), Panning]
  }
}
