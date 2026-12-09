import { useEditor, useValue } from 'tldraw'

import { effectsOf } from './AdjustPanel'

export function effectPad(shape: { meta: Record<string, unknown> }) {
  const { shadow, blur } = effectsOf(shape)
  return Math.ceil((shadow ? Math.max(Math.abs(shadow.x), Math.abs(shadow.y)) + shadow.blur * 1.5 : 0) + blur * 3)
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
