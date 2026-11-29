import { outputNodesOf, titleTags, widgetsOf } from './catalog'
import { assignSlots, emptyIo, inputFromWidget, isInputExposed, isMediaKind, toggleOutput } from './io'
import type { ActionInput, ActionIo, ObjectInfo, PromptGraph, Widget } from './types'

const IMAGE_MARKERS = ['image', 'image2', 'base', 'front', 'left', 'back', 'right', 'last', 'mask']
const OPTIONAL_MARKERS = new Set(['image2', 'base', 'last'])
const TEXT_KEYS = ['text', 'prompt', 'value', 'string', 'tags', 'caption', 'style', 'target_text']
const LYRICS_KEYS = ['lyrics', 'value', 'text', 'string']
const NUMBER_KEYS: Record<string, string[]> = {
  width: ['value', 'width'],
  height: ['value', 'height'],
  count: ['value', 'batch_size', 'amount'],
  seconds: ['value', 'seconds', 'duration', 'max_duration'],
  strength: ['value', 'denoise', 'strength'],
  frames: ['value', 'length', 'frames', 'frame_count', 'num_frames'],
  pad: ['value', 'pad', 'padding'],
  layers: ['value', 'layers', 'num_layers'],
}

function pick(list: Widget[], names: string[]): Widget | undefined {
  for (const name of names) {
    const hit = list.find((w) => w.input === name)
    if (hit) return hit
  }
  return list.length === 1 ? list[0] : undefined
}

function picksFor(marker: string, own: Widget[]): Array<[Widget | undefined, Partial<ActionInput>]> {
  const ofKind = (kind: Widget['kind']) => own.filter((w) => w.kind === kind)
  const numbers = own.filter((w) => w.ptype === 'INT' || w.ptype === 'FLOAT')
  if (IMAGE_MARKERS.includes(marker)) {
    const extra: Partial<ActionInput> = { required: !OPTIONAL_MARKERS.has(marker) }
    if (marker === 'mask') extra.role = 'mask'
    return [[ofKind('image')[0], extra]]
  }
  if (marker === 'video' || marker === 'audio') return [[ofKind(marker)[0], {}]]
  if (marker === 'prompt') return [[pick(ofKind('text'), TEXT_KEYS), { prompt: true }]]
  if (marker === 'lyrics') return [[pick(ofKind('text'), LYRICS_KEYS), {}]]
  if (marker === 'size') return [[numbers.find((w) => w.input === 'width'), {}], [numbers.find((w) => w.input === 'height'), {}]]
  if (NUMBER_KEYS[marker]) return [[pick(numbers, NUMBER_KEYS[marker]), {}]]
  return []
}

export function suggestIo(graph: PromptGraph, objectInfo: ObjectInfo): ActionIo {
  const widgets = widgetsOf(graph, objectInfo)
  const used = new Set<string>()
  let io = emptyIo()
  const saves: string[] = []
  for (const [id, node] of Object.entries(graph)) {
    const own = widgets.filter((w) => w.node === id)
    for (const tag of titleTags(node)) {
      const marker = tag.slice(1)
      if (used.has(marker)) continue
      if (marker === 'save') {
        saves.push(id)
        used.add(marker)
        continue
      }
      for (const [w, extra] of picksFor(marker, own)) {
        if (!w || isInputExposed(io, w)) continue
        const label = marker === 'size' ? w.input : w.customTitle || marker
        io = { inputs: [...io.inputs, { ...inputFromWidget(io, w, label), ...extra }], outputs: io.outputs }
        used.add(marker)
      }
    }
  }
  const marked = Object.values(graph).some((node) => titleTags(node).some((tag) => picksFor(tag.slice(1), []).length > 0))
  if (!marked) {
    for (const w of widgets) if (isMediaKind(w.kind)) io = { inputs: [...io.inputs, inputFromWidget(io, w)], outputs: io.outputs }
  }
  const outputNodes = outputNodesOf(graph, objectInfo)
  const picked = saves.length ? outputNodes.filter((n) => saves.includes(n.node)) : outputNodes.length === 1 ? outputNodes : []
  for (const n of picked) io = toggleOutput(io, n)
  return assignSlots(io)
}
