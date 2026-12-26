import { problem } from './check'
import { fullLabel, isMediaKind, promptInput } from './io'
import { surfaceOf } from './surface'
import type { ActionDef, ActionInput, ActionValues, MediaKind, OutputKind, ParamType, Problem, Surface } from './types'
import { coerce, randomKey } from './values'

export interface DescribedInput {
  key: string
  label: string
  kind: MediaKind
  required: boolean
  role?: 'mask'
  default?: unknown
}

export interface DescribedParam {
  key: string
  label: string
  type: ParamType
  min?: number
  max?: number
  step?: number
  choices?: Array<string | number>
  multiline?: boolean
  default?: unknown
  random?: boolean
  required?: boolean
}

export interface ActionDescription {
  id: string
  name: string
  description?: string
  surface: Surface
  prompt: { label: string; default?: unknown; required: boolean } | null
  inputs: DescribedInput[]
  params: DescribedParam[]
  outputs: Array<{ label: string; kind: OutputKind }>
}

function describeParam(it: ActionInput): DescribedParam {
  const p: DescribedParam = { key: it.key, label: fullLabel(it), type: it.ptype ?? 'STRING' }
  const props = it.props ?? {}
  if (props.min !== undefined) p.min = props.min
  if (props.max !== undefined) p.max = props.max
  if (props.step !== undefined) p.step = props.step
  if (props.values) p.choices = props.values
  if (props.multiline) p.multiline = true
  if (it.default !== undefined) p.default = it.default
  if (it.random) p.random = true
  if (it.kind === 'text' && it.required) p.required = true
  return p
}

export function describeAction(def: ActionDef): ActionDescription {
  const prompt = promptInput(def.io)
  const inputs: DescribedInput[] = []
  const params: DescribedParam[] = []
  for (const it of def.io.inputs) {
    if (it === prompt) continue
    if (isMediaKind(it.kind)) {
      const d: DescribedInput = { key: it.key, label: it.label, kind: it.kind, required: Boolean(it.required) }
      if (it.role) d.role = it.role
      if (it.default !== undefined) d.default = it.default
      inputs.push(d)
    } else params.push(describeParam(it))
  }
  const out: ActionDescription = {
    id: def.id,
    name: def.name,
    surface: surfaceOf(def),
    prompt: prompt ? { label: prompt.label, default: prompt.default, required: Boolean(prompt.required) } : null,
    inputs,
    params,
    outputs: def.io.outputs.map((o) => ({ label: o.label, kind: o.kind })),
  }
  if (def.description) out.description = def.description
  return out
}

export interface RunArgs {
  inputs?: Record<string, unknown>
  params?: Record<string, unknown>
  prompt?: unknown
}

export interface ParsedRun {
  inputs: Record<string, unknown>
  values: ActionValues
  problems: Problem[]
}

function lookup(list: ActionInput[]): (name: string) => ActionInput | undefined {
  const byName = new Map<string, ActionInput>()
  for (const it of list) for (const n of [it.key, fullLabel(it), it.label]) if (!byName.has(n.toLowerCase())) byName.set(n.toLowerCase(), it)
  return (name) => byName.get(name.trim().toLowerCase())
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === ''

export function parseRunArgs(def: ActionDef, args: RunArgs): ParsedRun {
  const prompt = promptInput(def.io)
  const media = def.io.inputs.filter((it) => isMediaKind(it.kind))
  const settable = def.io.inputs.filter((it) => !isMediaKind(it.kind))
  const inputs: Record<string, unknown> = {}
  const values: ActionValues = {}
  const problems: Problem[] = []
  const findMedia = lookup(media)
  for (const [name, raw] of Object.entries(args.inputs ?? {})) {
    const it = findMedia(name)
    if (!it) problems.push(problem('unknownName', name))
    else if (!isEmpty(raw)) inputs[it.key] = raw
  }
  const findParam = lookup(settable)
  for (const [name, raw] of Object.entries(args.params ?? {})) {
    const it = findParam(name)
    if (!it) {
      problems.push(problem('unknownName', name))
      continue
    }
    if (it.random && String(raw).toLowerCase() === 'random') {
      values[randomKey(it.key)] = true
      continue
    }
    const v = coerce(it, raw)
    if (v === undefined && !isEmpty(raw)) problems.push(problem('badValue', it.label, JSON.stringify(raw)))
    else if (v !== undefined) {
      values[it.key] = v
      if (it.random) values[randomKey(it.key)] = false
    }
  }
  if (!isEmpty(args.prompt)) {
    if (prompt) values[prompt.key] = coerce(prompt, args.prompt)
    else problems.push(problem('noPrompt'))
  }
  for (const it of media) if (it.required && inputs[it.key] === undefined) problems.push(problem('missingValue', it.label))
  for (const it of settable) {
    if (it.required && isEmpty(values[it.key]) && isEmpty(it.default)) problems.push(problem('missingValue', it.label))
  }
  return { inputs, values, problems }
}
