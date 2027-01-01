import { outputNodesOf, widgetsOf } from './catalog'
import { checkAction, readWorkflow } from './check'
import { assignSlots, defaultInputLabel, emptyIo, isMediaKind, normalizeIo } from './io'
import { suggestIo } from './markers'
import { createAction, rebind, withIo } from './rebind'
import type { ActionDef, ActionInput, ActionIo, InputKind, InputProps, ObjectInfo, OutputKind, ParamType, Problem, PromptGraph } from './types'

export const AUTHORING_RULES = [
  'A custom action wraps an API-format ComfyUI workflow (in ComfyUI: File > Export (API)) with a name, inputs, params and outputs.',
  'inspect {workflow} lists the widgets that can be exposed (node, input, kind image|video|audio|model|text|param, type, value, range or choices)',
  'and the output nodes, plus a suggested io read from @markers in node titles (@image, @image2, @mask, @video, @audio, @prompt, @save).',
  'save {workflow, name, description, io} stores a new action; io is {inputs: [{node, input, label?, required?, prompt? (the main prompt, text only),',
  'random? (INT only: a new value each run), role? "mask"}], outputs: [{node, label?}]}; without io the suggested one is used.',
  'Media inputs are required unless required is false. The first output is the result; each output kind appears once (image and images may both).',
  'save {action, ...} updates that action: a new workflow is matched to the bound nodes by class and title, and inputs it cannot match are listed.',
  'delete {action} removes an action.',
].join(' ')

type Spec = Record<string, unknown>

export function workflowFrom(raw: unknown): PromptGraph {
  if (raw == null) throw new Error('give workflow: the API-format workflow JSON (an object of node id -> {class_type, inputs})')
  const read = readWorkflow(raw)
  if ('problem' in read) throw new Error(read.problem.text)
  return read.graph
}

export function ioFromSpec(raw: unknown, graph: PromptGraph, objectInfo: ObjectInfo): ActionIo {
  const spec = (raw && typeof raw === 'object' ? raw : {}) as { inputs?: Spec[]; outputs?: Spec[] }
  const widgets = widgetsOf(graph, objectInfo)
  const outs = outputNodesOf(graph, objectInfo)
  let io = emptyIo()
  for (const it of spec.inputs ?? []) {
    const w = widgets.find((x) => x.node === String(it.node) && x.input === String(it.input))
    if (!w) throw new Error(`node ${String(it.node)} has no widget ${String(it.input)} to expose; inspect lists them`)
    const value = isMediaKind(w.kind) ? undefined : w.value
    const entry = { kind: w.kind, ptype: w.ptype, props: w.props, default: value, ...it, node: w.node, input: w.input, label: it.label ?? defaultInputLabel(io, w) }
    io = normalizeIo({ inputs: [...io.inputs, entry], outputs: [] })
  }
  const outputs = (spec.outputs ?? []).map((it) => {
    const o = outs.find((x) => x.node === String(it.node))
    if (!o) throw new Error(`node ${String(it.node)} is not an output node; inspect lists them`)
    return { kind: o.kind, ...it, node: o.node, label: it.label ?? (o.customTitle || o.title) }
  })
  return normalizeIo({ inputs: io.inputs, outputs })
}

function withKeysOf(previous: ActionIo, io: ActionIo): ActionIo {
  const keyOf = (it: ActionInput) => previous.inputs.find((p) => p.node === it.node && p.input === it.input)?.key ?? ''
  return assignSlots({ inputs: io.inputs.map((it) => ({ ...it, key: keyOf(it) })), outputs: io.outputs })
}

export interface InspectedWidget extends InputProps {
  node: string
  input: string
  kind: InputKind
  type: ParamType
  title: string
  value: unknown
}

export interface Inspection {
  inputs: InspectedWidget[]
  outputs: Array<{ node: string; kind: OutputKind; title: string }>
  suggested: ActionIo
  problems: string[]
}

export function inspectWorkflow(graph: PromptGraph, objectInfo: ObjectInfo): Inspection {
  const suggested = suggestIo(graph, objectInfo)
  return {
    inputs: widgetsOf(graph, objectInfo).map((w) => ({ node: w.node, input: w.input, kind: w.kind, type: w.ptype, title: w.title, value: w.value, ...w.props })),
    outputs: outputNodesOf(graph, objectInfo).map((o) => ({ node: o.node, kind: o.kind, title: o.title })),
    suggested,
    problems: checkAction({ workflow: graph, io: suggested }, objectInfo).map((p) => p.text),
  }
}

export interface DraftArgs {
  old?: ActionDef
  workflow?: unknown
  name?: unknown
  description?: unknown
  io?: unknown
}

export interface Draft {
  def: ActionDef
  problems: Problem[]
  unmatched: string[]
}

export function saveDraft({ old, workflow, name, description, io }: DraftArgs, objectInfo: ObjectInfo): Draft {
  const named = typeof name === 'string' ? name.trim() : ''
  if (!old && !named) throw new Error('give name: the action name shown to the user')
  let def: ActionDef
  let unmatched: string[] = []
  if (old) {
    const next = workflow == null ? null : rebind(old, workflowFrom(workflow))
    def = next?.def ?? old
    unmatched = next ? [...next.unmatched, ...next.unmatchedOutputs].map((it) => it.label) : []
  } else {
    const graph = workflowFrom(workflow)
    def = createAction({ name: named, workflow: graph, io: suggestIo(graph, objectInfo) })
  }
  if (io != null) def = withIo(def, withKeysOf(def.io, ioFromSpec(io, def.workflow, objectInfo)))
  if (named) def = { ...def, name: named }
  if (description != null) def = { ...def, description: String(description).trim() || undefined }
  return { def, problems: checkAction(def, objectInfo), unmatched }
}
