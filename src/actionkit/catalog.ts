import type {
  InputKind, InputProps, InputSpec, MediaKind, NodeInfo, ObjectInfo, OutputKind, OutputNode, ParamType, PromptGraph, PromptNode, Widget,
} from './types'

const UPLOAD_KIND: Array<[string, MediaKind]> = [
  ['image_upload', 'image'],
  ['video_upload', 'video'],
  ['audio_upload', 'audio'],
  ['file_upload', 'model'],
]

const DATA_KIND: Record<string, OutputKind> = {
  IMAGE: 'image',
  VIDEO: 'video',
  AUDIO: 'audio',
  STRING: 'text',
  MESH: 'model',
  SPLAT: 'model',
}

const FRAME_ENCODERS = new Set(['SaveWEBM', 'VHS_VideoCombine'])
const PARAM_TYPES: readonly ParamType[] = ['INT', 'FLOAT', 'BOOLEAN', 'STRING', 'COMBO', 'COLOR']
const AUTOGROW = 'COMFY_AUTOGROW_V3'
const DYNAMIC_COMBO = 'COMFY_DYNAMICCOMBO_V3'

export function isLink(value: unknown): value is [string | number, number] {
  return Array.isArray(value) && value.length === 2 && (typeof value[0] === 'string' || typeof value[0] === 'number') && typeof value[1] === 'number'
}

export const titleTags = (node: PromptNode): string[] => (node._meta?.title ?? '').toLowerCase().split(/[\s,]+/).filter((w) => w.startsWith('@'))

export function customTitleOf(node: PromptNode, info?: NodeInfo): string {
  const title = (node._meta?.title ?? '').split(/\s+/).filter((w) => !w.startsWith('@')).join(' ').trim()
  return title === node.class_type || title === info?.display_name ? '' : title
}

export function titleOf(node: PromptNode, info?: NodeInfo): string {
  return customTitleOf(node, info) || info?.display_name || node.class_type
}

export function specOf(info: NodeInfo | undefined, name: string): InputSpec | undefined {
  const input = info?.input
  if (!input) return undefined
  if (input.required && Object.hasOwn(input.required, name)) return input.required[name]
  if (input.optional && Object.hasOwn(input.optional, name)) return input.optional[name]
  return undefined
}

function optionsOf(spec: InputSpec): Record<string, unknown> {
  const opts = spec[1]
  return opts && typeof opts === 'object' && !Array.isArray(opts) ? (opts as Record<string, unknown>) : {}
}

type SpecGroup = { required?: Record<string, InputSpec>; optional?: Record<string, InputSpec> }

export function widgetSpecOf(node: PromptNode, info: NodeInfo | undefined, name: string): InputSpec | undefined {
  const own = specOf(info, name)
  if (own) return own
  const dot = name.indexOf('.')
  if (dot < 0) return undefined
  const group = name.slice(0, dot)
  const spec = specOf(info, group)
  if (!spec || spec[0] !== DYNAMIC_COMBO) return undefined
  const options = optionsOf(spec).options
  const picked = Array.isArray(options) ? options.find((o) => o && typeof o === 'object' && (o as { key?: unknown }).key === node.inputs[group]) : undefined
  const inputs = (picked as { inputs?: SpecGroup } | undefined)?.inputs
  const sub = name.slice(dot + 1)
  if (inputs?.required && Object.hasOwn(inputs.required, sub)) return inputs.required[sub]
  if (inputs?.optional && Object.hasOwn(inputs.optional, sub)) return inputs.optional[sub]
  return undefined
}

export function paramTypeOf(spec: InputSpec): ParamType | null {
  if (Array.isArray(spec[0])) return 'COMBO'
  const type = String(spec[0] ?? '').toUpperCase() as ParamType
  return PARAM_TYPES.includes(type) ? type : null
}

export function classifyWidget(spec: InputSpec): InputKind | null {
  const opts = optionsOf(spec)
  for (const [flag, kind] of UPLOAD_KIND) if (opts[flag]) return kind
  switch (paramTypeOf(spec)) {
    case 'STRING': return 'text'
    case 'INT':
    case 'FLOAT':
    case 'BOOLEAN':
    case 'COLOR':
    case 'COMBO': return 'param'
    default: return null
  }
}

const isChoice = (v: unknown): v is string | number => typeof v === 'string' || typeof v === 'number'

export function propsOf(spec: InputSpec): InputProps {
  const opts = optionsOf(spec)
  const props: InputProps = {}
  for (const k of ['min', 'max', 'step'] as const) if (typeof opts[k] === 'number') props[k] = opts[k] as number
  if (typeof opts.multiline === 'boolean') props.multiline = opts.multiline
  if (typeof opts.round === 'number' || typeof opts.round === 'boolean') props.round = opts.round
  const list = Array.isArray(spec[0]) ? spec[0] : opts.options
  if (paramTypeOf(spec) === 'COMBO' && Array.isArray(list)) props.values = list.filter(isChoice)
  return props
}

export function widgetsOf(graph: PromptGraph, objectInfo: ObjectInfo): Widget[] {
  const out: Widget[] = []
  for (const [id, node] of Object.entries(graph)) {
    const info = objectInfo[node.class_type]
    if (!info) continue
    for (const [name, value] of Object.entries(node.inputs ?? {})) {
      if (isLink(value)) continue
      const spec = widgetSpecOf(node, info, name)
      const kind = spec ? classifyWidget(spec) : null
      const ptype = spec ? paramTypeOf(spec) : null
      if (!spec || !kind || !ptype) continue
      out.push({
        node: id, input: name, classType: node.class_type, title: titleOf(node, info), customTitle: customTitleOf(node, info),
        kind, ptype, props: propsOf(spec), value,
      })
    }
  }
  return out
}

function dataKind(type: unknown): OutputKind | null {
  if (typeof type !== 'string') return null
  for (const t of type.split(',')) {
    const k = DATA_KIND[t] ?? (t.startsWith('FILE_3D') ? 'model' : null)
    if (k) return k
  }
  return null
}

export function outputKindOf(node: PromptNode, info: NodeInfo | undefined): OutputKind | null {
  if (!info?.output_node) return null
  if (FRAME_ENCODERS.has(node.class_type)) return 'video'
  for (const [name, value] of Object.entries(node.inputs ?? {})) {
    if (!isLink(value)) continue
    const k = dataKind(specOf(info, name)?.[0])
    if (k) return k
  }
  for (const type of info.output ?? []) {
    const k = dataKind(type)
    if (k) return k
  }
  return null
}

export function outputNodesOf(graph: PromptGraph, objectInfo: ObjectInfo): OutputNode[] {
  const out: OutputNode[] = []
  for (const [id, node] of Object.entries(graph)) {
    const info = objectInfo[node.class_type]
    const kind = outputKindOf(node, info)
    if (kind) out.push({ node: id, classType: node.class_type, title: titleOf(node, info), customTitle: customTitleOf(node, info), kind })
  }
  return out
}

export function isRequiredInput(info: NodeInfo | undefined, name: string): boolean {
  const input = info?.input
  if (!input) return true
  if (input.required && Object.hasOwn(input.required, name)) return true
  if (input.optional && Object.hasOwn(input.optional, name)) return false
  const dot = name.indexOf('.')
  if (dot < 0) return true
  const group = name.slice(0, dot)
  const spec = specOf(info, group)
  if (!spec) return true
  if (input.optional && Object.hasOwn(input.optional, group)) return false
  if (spec[0] !== AUTOGROW) return true
  const template = optionsOf(spec).template as { names?: unknown; min?: unknown } | undefined
  const names = Array.isArray(template?.names) ? template.names : []
  const min = typeof template?.min === 'number' ? template.min : 0
  const at = names.indexOf(name.slice(dot + 1))
  return at >= 0 && at < min
}
