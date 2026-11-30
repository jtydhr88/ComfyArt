export type LeftDrag = 'pan' | 'select'
export type WheelMode = 'zoom' | 'pan'
export type Gestures = { leftDrag: LeftDrag; wheel: WheelMode }

export const LEFT_SETTING = 'Comfy.Canvas.LeftMouseClickBehavior'
export const WHEEL_SETTING = 'Comfy.Canvas.MouseWheelScroll'

export const DEFAULT_GESTURES: Gestures = { leftDrag: 'pan', wheel: 'zoom' }

export function parseLeftDrag(value: unknown): LeftDrag {
  return value === 'select' ? 'select' : 'pan'
}

export function parseWheel(value: unknown): WheelMode {
  return value === 'panning' ? 'pan' : 'zoom'
}

export function parseGestures(left: unknown, wheel: unknown): Gestures {
  return { leftDrag: parseLeftDrag(left), wheel: parseWheel(wheel) }
}

export function sameGestures(a: Gestures, b: Gestures): boolean {
  return a.leftDrag === b.leftDrag && a.wheel === b.wheel
}
