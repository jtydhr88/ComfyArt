import { atom, react, unsafe__withoutCapture, Vec, type Editor, type TLEventInfo } from 'tldraw'

import { DEFAULT_GESTURES, LEFT_SETTING, parseGestures, sameGestures, WHEEL_SETTING, type Gestures } from './comfyGestures'
import { readLocal, writeLocal } from './localPrefs'

const KEY = 'comfyart.comfyGestures'
const MAX_WHEEL_STEP = 10

export const gesturesOnAtom = atom('comfy gestures on', readLocal(KEY) === '1')
const settingsAtom = atom<Gestures>('comfy gestures settings', DEFAULT_GESTURES, { isEqual: sameGestures })

export const activeGestures = () => (gesturesOnAtom.get() ? settingsAtom.get() : null)

async function setting(id: string): Promise<unknown> {
  const res = await fetch(`/api/settings/${id}`).catch(() => null)
  return res?.ok ? res.json().catch(() => null) : null
}

async function loadGestures() {
  const [left, wheel] = await Promise.all([setting(LEFT_SETTING), setting(WHEEL_SETTING)])
  settingsAtom.set(parseGestures(left, wheel))
}

export function setGesturesOn(on: boolean) {
  gesturesOnAtom.set(on)
  writeLocal(KEY, on ? '1' : '0')
  if (on) void loadGestures()
}

function zoomWheel(editor: Editor, info: TLEventInfo) {
  if (info.type !== 'wheel' || activeGestures()?.wheel !== 'zoom') return
  const { x: cx, y: cy, z: cz } = editor.getCamera()
  const { x: dx, y: dy, z: dz = 0 } = info.delta
  const turn = dy || dx
  const step = dz || (Math.sign(turn) * Math.min(Math.abs(turn), MAX_WHEEL_STEP)) / 100
  const zoom = cz + step * editor.getCameraOptions().zoomSpeed * cz
  const { x, y } = editor.inputs.getCurrentScreenPoint()
  editor.stopCameraAnimation()
  editor.setCamera(new Vec(cx + x / zoom - x / cz, cy + y / zoom - y / cz, zoom), { immediate: true })
}

export function gestureKeys(editor: Editor): Record<string, [string, () => void]> {
  const animation = { duration: editor.options.animationMediumMs }
  const whenOn = (run: () => void) => () => { if (gesturesOnAtom.get()) run() }
  return {
    'ca-gesture-fit': ['.', whenOn(() => (editor.getSelectedShapeIds().length ? editor.zoomToSelection({ animation }) : editor.zoomToFit({ animation })))],
    'ca-gesture-zoom-in': ['alt+=', whenOn(() => editor.zoomIn(undefined, { animation }))],
    'ca-gesture-zoom-out': ['alt+-', whenOn(() => editor.zoomOut(undefined, { animation }))],
  }
}

export function registerGestures(editor: Editor) {
  const stopApply = react('comfy gestures', () => {
    const active = activeGestures()
    const wheelBehavior = active?.wheel === 'zoom' ? 'none' : 'pan'
    unsafe__withoutCapture(() => {
      Object.assign(editor.options, { rightClickPanning: !active })
      if (editor.getCameraOptions().wheelBehavior !== wheelBehavior) editor.setCameraOptions({ wheelBehavior })
    })
  })
  const onEvent = (info: TLEventInfo) => zoomWheel(editor, info)
  const onVisible = () => { if (!document.hidden && gesturesOnAtom.get()) void loadGestures() }
  editor.on('event', onEvent)
  document.addEventListener('visibilitychange', onVisible)
  if (gesturesOnAtom.get()) void loadGestures()
  return () => {
    stopApply()
    editor.off('event', onEvent)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
