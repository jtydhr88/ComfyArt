import type { ActionInput, ActionIo, ActionOutput, InputKind, InputProps, MediaKind, OutputKind, OutputNode, ParamType, Widget } from './types'

export const MEDIA_KINDS: readonly MediaKind[] = ['image', 'video', 'audio', 'model']
export const INPUT_KINDS: readonly InputKind[] = [...MEDIA_KINDS, 'text', 'param']
export const OUTPUT_KINDS: readonly OutputKind[] = ['image', 'images', 'video', 'audio', 'text', 'model']
const PARAM_TYPES: readonly ParamType[] = ['INT', 'FLOAT', 'BOOLEAN', 'STRING', 'COMBO', 'COLOR']
const PROP_KEYS = ['min', 'max', 'step', 'values', 'multiline', 'round', 'slider'] as const

export function isMediaKind(kind: InputKind): kind is MediaKind {
  return (MEDIA_KINDS as readonly string[]).includes(kind)
}

export function inputKey(node: string, input: string): string {
  if (input.includes('#/')) return `cio_${node}_${input.replace('#', '').replaceAll('/', '_')}`
  return 'cio_' + `${node}_${input}`.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
}

export function emptyIo(): ActionIo {
  return { inputs: [], outputs: [] }
}

function keysOf(inputs: ActionInput[]): string[] {
  const taken = new Set<string>()
  const keys = inputs.map(({ key }) => {
    if (!key || taken.has(key)) return ''
    taken.add(key)
    return key
  })
  return keys.map((key, i) => {
    if (key) return key
    const base = inputKey(inputs[i].node, inputs[i].input)
    let next = base
    for (let n = 2; taken.has(next); n++) next = `${base}_${n}`
    taken.add(next)
    return next
  })
}

export function assignSlots(io: ActionIo): ActionIo {
  const counters: Partial<Record<InputKind, number>> = {}
  const keys = keysOf(io.inputs)
  const inputs = io.inputs.map((it, i) => {
    const next: ActionInput = { ...it, key: keys[i] }
    if (it.kind === 'param') delete next.slot
    else {
      next.slot = counters[it.kind] ?? 0
      counters[it.kind] = next.slot + 1
    }
    return next
  })
  return { inputs, outputs: io.outputs }
}

function pickProps(props: unknown): InputProps {
  const out: Record<string, unknown> = {}
  if (!props || typeof props !== 'object') return out
  for (const k of PROP_KEYS) if ((props as Record<string, unknown>)[k] !== undefined) out[k] = (props as Record<string, unknown>)[k]
  return out as InputProps
}

function asParamType(raw: unknown): ParamType {
  const t = String(raw || 'STRING').toUpperCase() as ParamType
  return PARAM_TYPES.includes(t) ? t : 'STRING'
}

function normalizeInput(it: Record<string, unknown>, kind: InputKind): ActionInput {
  const node = String(it.node)
  const name = String(it.input)
  const entry: ActionInput = { node, input: name, kind, label: String(it.label || name), key: typeof it.key === 'string' ? it.key : '' }
  if (kind !== 'param') entry.required = Boolean(it.required ?? isMediaKind(kind))
  if (kind === 'image' && it.role === 'mask') entry.role = 'mask'
  if (isMediaKind(kind) && typeof it.default === 'string' && it.default) entry.default = it.default
  if (kind === 'param' || kind === 'text') {
    entry.ptype = asParamType(it.ptype)
    entry.props = pickProps(it.props)
    entry.default = it.default
  }
  if (kind === 'param') entry.random = Boolean(it.random) && entry.ptype === 'INT'
  if (kind === 'text') entry.prompt = Boolean(it.prompt)
  if (typeof it.part === 'string' && it.part) entry.part = it.part
  return entry
}

export function normalizeIo(raw: unknown): ActionIo {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const inputs: ActionInput[] = []
  const seen = new Set<string>()
  for (const it of Array.isArray(data.inputs) ? data.inputs : []) {
    if (!it || typeof it !== 'object') continue
    const { node, input, kind } = it as Record<string, unknown>
    if (!node || !input || !(INPUT_KINDS as readonly unknown[]).includes(kind)) continue
    const id = `${String(node)}\u0000${String(input)}`
    if (seen.has(id)) continue
    seen.add(id)
    inputs.push(normalizeInput(it as Record<string, unknown>, kind as InputKind))
  }
  const outputs: ActionOutput[] = []
  const nodes = new Set<string>()
  const kinds = new Set<string>()
  for (const it of Array.isArray(data.outputs) ? data.outputs : []) {
    if (!it || typeof it !== 'object') continue
    const { node, kind, label } = it as Record<string, unknown>
    if (!node || !(OUTPUT_KINDS as readonly unknown[]).includes(kind) || nodes.has(String(node)) || kinds.has(String(kind))) continue
    nodes.add(String(node))
    kinds.add(String(kind))
    outputs.push({ node: String(node), kind: kind as OutputKind, label: String(label || kind) })
  }
  return assignSlots({ inputs, outputs })
}

export function defaultInputLabel(io: ActionIo, w: Widget, kindName?: string): string {
  if (isMediaKind(w.kind)) {
    if (w.customTitle) return w.customTitle
    return `${kindName ?? w.kind} ${io.inputs.filter((it) => it.kind === w.kind).length + 1}`
  }
  return `${w.customTitle || w.title} · ${w.input}`
}

export function inputFromWidget(io: ActionIo, w: Widget, label?: string): ActionInput {
  return normalizeInput({
    node: w.node, input: w.input, key: inputKey(w.node, w.input), label: label ?? defaultInputLabel(io, w), ptype: w.ptype, props: w.props,
    default: isMediaKind(w.kind) ? undefined : w.value,
  }, w.kind)
}

export function isInputExposed(io: ActionIo, w: Pick<Widget, 'node' | 'input'>): boolean {
  return io.inputs.some((it) => it.node === w.node && it.input === w.input)
}

export function isOutputExposed(io: ActionIo, n: Pick<OutputNode, 'node'>): boolean {
  return io.outputs.some((o) => o.node === n.node)
}

export function toggleInput(io: ActionIo, w: Widget, label?: string): ActionIo {
  const inputs = isInputExposed(io, w)
    ? io.inputs.filter((it) => it.node !== w.node || it.input !== w.input)
    : [...io.inputs, inputFromWidget(io, w, label)]
  return assignSlots({ inputs, outputs: io.outputs })
}

const SIBLING: Partial<Record<OutputKind, OutputKind>> = { image: 'images', images: 'image' }

export function toggleOutput(io: ActionIo, n: OutputNode, label?: string): ActionIo {
  if (isOutputExposed(io, n)) return { inputs: io.inputs, outputs: io.outputs.filter((o) => o.node !== n.node) }
  const taken = (k: OutputKind) => io.outputs.some((o) => o.kind === k)
  const alt = SIBLING[n.kind]
  const kind = taken(n.kind) && alt && !taken(alt) ? alt : n.kind
  const outputs = io.outputs.filter((o) => o.kind !== kind)
  outputs.push({ node: n.node, kind, label: label ?? (n.customTitle || n.title) })
  return { inputs: io.inputs, outputs }
}

export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr
  const out = [...arr]
  const [it] = out.splice(from, 1)
  out.splice(to, 0, it)
  return out
}

export function updateInput(io: ActionIo, index: number, patch: Partial<Pick<ActionInput, 'label' | 'required' | 'role' | 'prompt' | 'random'>>): ActionIo {
  const inputs = io.inputs.map((it, i) => {
    if (i === index) {
      const next = { ...it, ...patch }
      if (patch.role === undefined && 'role' in patch) delete next.role
      return next
    }
    return patch.prompt && it.prompt ? { ...it, prompt: false } : it
  })
  return { inputs, outputs: io.outputs }
}

export function updateOutput(io: ActionIo, index: number, patch: Partial<Pick<ActionOutput, 'label'>>): ActionIo {
  return { inputs: io.inputs, outputs: io.outputs.map((o, i) => (i === index ? { ...o, ...patch } : o)) }
}

export function toggleBatch(io: ActionIo, index: number): ActionIo {
  const o = io.outputs[index]
  const next = o && SIBLING[o.kind]
  if (!next || io.outputs.some((x, i) => i !== index && x.kind === next)) return io
  return { inputs: io.inputs, outputs: io.outputs.map((x, i) => (i === index ? { ...x, kind: next } : x)) }
}

export function removeInput(io: ActionIo, index: number): ActionIo {
  return assignSlots({ inputs: io.inputs.filter((_, i) => i !== index), outputs: io.outputs })
}

export function removeOutput(io: ActionIo, index: number): ActionIo {
  return { inputs: io.inputs, outputs: io.outputs.filter((_, i) => i !== index) }
}

export function moveInput(io: ActionIo, from: number, to: number): ActionIo {
  return assignSlots({ inputs: moveItem(io.inputs, from, to), outputs: io.outputs })
}

export function moveOutput(io: ActionIo, from: number, to: number): ActionIo {
  return { inputs: io.inputs, outputs: moveItem(io.outputs, from, to) }
}

export function inputTargets(io: ActionIo, index: number, widgets: Widget[]): Widget[] {
  const others = { inputs: io.inputs.filter((_, i) => i !== index), outputs: [] }
  return widgets.filter((w) => w.kind === io.inputs[index].kind && !isInputExposed(others, w))
}

export function outputTargets(io: ActionIo, index: number, nodes: OutputNode[]): OutputNode[] {
  const { kind } = io.outputs[index]
  const others = { inputs: [], outputs: io.outputs.filter((_, i) => i !== index) }
  return nodes.filter((n) => (n.kind === kind || SIBLING[n.kind] === kind) && !isOutputExposed(others, n))
}

export const fullLabel = (it: ActionInput): string => (it.part ? `${it.part} · ${it.label}` : it.label)

export function primaryInput(io: ActionIo): ActionInput | undefined {
  return io.inputs.find((it) => isMediaKind(it.kind) && it.required && it.role !== 'mask')
}

export function primaryOutput(io: ActionIo): ActionOutput | undefined {
  return io.outputs[0]
}

export function promptInput(io: ActionIo): ActionInput | undefined {
  return io.inputs.find((it) => it.kind === 'text' && it.prompt)
}
