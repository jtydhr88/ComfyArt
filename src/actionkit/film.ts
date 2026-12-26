import { buildPrompt } from './build'
import { fullLabel, isMediaKind, normalizeIo } from './io'
import { inputName, splitInput } from './jsonInput'
import { createAction } from './rebind'
import type { ActionDef, ActionInput, ActionIo, ActionValues, MediaKind, ParamType, PromptGraph } from './types'
import { valueFor } from './values'

export interface FilmField {
  type: string
  label: string
  value: unknown
  node: string
  input: string
  path?: string[]
  options?: Array<string | number>
  min?: number
  max?: number
  step?: number
  part?: string
}

export interface FilmMedia {
  node: string
  input: string
  kind: MediaKind
  label: string
  value: string
}

export interface FilmPayload {
  film: string
  title: string
  workflow: PromptGraph
  output: string
  fields: FilmField[]
  media: FilmMedia[]
  poster?: { t: number }
  duration?: number
}

export interface Film {
  film: string
  title: string
  workflow: PromptGraph
  io: ActionIo
  values: ActionValues
  poster?: number
  duration?: number
}

export interface FilmChange {
  key: string
  label: string
  value: unknown
}

export interface CarriedOver {
  film: Film
  kept: FilmChange[]
  gone: FilmChange[]
}

const FIELD_TYPES: Record<string, ParamType> = { string: 'STRING', number: 'FLOAT', int: 'INT', bool: 'BOOLEAN', color: 'COLOR' }

function fieldInput(f: FilmField) {
  const input = f.path ? inputName(f.input, f.path) : f.input
  const field = { node: f.node, input, label: f.label, default: f.value, part: f.part }
  if (f.options) return { ...field, kind: 'param', ptype: 'COMBO', props: { values: f.options } }
  if (f.type === 'string') return { ...field, kind: 'text', ptype: 'STRING', props: String(f.value).includes('\n') ? { multiline: true } : {} }
  const { min, max, step } = f
  return { ...field, kind: 'param', ptype: FIELD_TYPES[f.type], props: { min, max, step, slider: (min !== undefined && max !== undefined) || undefined } }
}

export function filmFrom(p: FilmPayload): Film {
  const media = p.media.map((m) => ({ node: m.node, input: m.input, kind: m.kind, label: m.label, required: false, default: m.value }))
  const fields = p.fields.filter((f) => FIELD_TYPES[f.type]).map(fieldInput)
  const io = normalizeIo({ inputs: [...media, ...fields], outputs: [{ node: p.output, kind: 'video', label: p.title }] })
  const film: Film = { film: p.film, title: p.title, workflow: p.workflow, io, values: {} }
  if (p.poster) film.poster = p.poster.t
  if (p.duration) film.duration = p.duration
  return film
}

export const filmPrompt = (film: Film): PromptGraph => buildPrompt({ workflow: film.workflow, io: film.io, keepSeeds: true }, film.values).graph

export const filmOutput = (film: Film): string => film.io.outputs[0].node

export const mainMedia = (io: ActionIo): ActionInput | undefined =>
  io.inputs.find((it) => it.kind === 'video') ?? io.inputs.find((it) => it.kind === 'image')

export function filmChanges(film: Film): FilmChange[] {
  return film.io.inputs
    .filter((it) => film.values[it.key] !== undefined && film.values[it.key] !== it.default)
    .map((it) => ({ key: it.key, label: fullLabel(it), value: film.values[it.key] }))
}

export interface FilmValue {
  node: string
  input: string
  path?: string[]
  value: unknown
}

export function filmValues(film: Film): FilmValue[] {
  return film.io.inputs.flatMap((it) => {
    const value = film.values[it.key] ?? it.default
    const { input, path } = splitInput(it.input)
    return value === undefined ? [] : [{ node: it.node, input, ...(path.length ? { path } : {}), value }]
  })
}

function fits(it: ActionInput, value: unknown): boolean {
  const { values, min = -Infinity, max = Infinity } = it.props ?? {}
  if (it.ptype === 'COMBO') return !!values?.some((v) => v === value)
  return typeof value !== 'number' || (value >= min && value <= max)
}

export function carryOver(from: Film, to: Film): CarriedOver {
  const values = { ...to.values }
  const kept: FilmChange[] = []
  const gone: FilmChange[] = []
  for (const change of filmChanges(from)) {
    const before = from.io.inputs.find((it) => it.key === change.key)!
    const now = to.io.inputs.find((it) => it.key === change.key)
    if (!now) gone.push(change)
    else if (now.default !== before.default) continue
    else if (!fits(now, change.value)) gone.push(change)
    else {
      values[change.key] = change.value
      kept.push(change)
    }
  }
  return { film: { ...to, values }, kept, gone }
}

export function filmAction(film: Film, name: string): ActionDef {
  const main = mainMedia(film.io)
  const inputs = film.io.inputs.map((it) => {
    if (it === main) return { ...it, required: true, default: undefined }
    return { ...it, default: isMediaKind(it.kind) ? film.values[it.key] ?? it.default : valueFor(it, film.values) }
  })
  return createAction({ name, workflow: film.workflow, io: normalizeIo({ inputs, outputs: film.io.outputs }), keepSeeds: true })
}
