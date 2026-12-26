import { classifyWidget, isLink, outputKindOf, widgetSpecOf } from './catalog'
import { primaryInput } from './io'
import { splitInput } from './jsonInput'
import { isMatched } from './rebind'
import type { ActionDef, ObjectInfo, Problem, ProblemCode, PromptGraph, Translate } from './types'

export const PROBLEM_TEXT: Record<ProblemCode, string> = {
  notJson: 'This file is not JSON.',
  uiFormat: 'This is a UI-format workflow. In ComfyUI, use File > Export (API) and import that file.',
  notApiFormat: 'This is not an API-format workflow: it needs an object of node id -> { class_type, inputs }.',
  noOutputs: 'Pick at least one output.',
  missingNode: '"{0}" points at node {1}, which is not in this workflow. Tick it again.',
  missingInput: '"{0}" points at {2} on node {1}, which that node does not have. Tick it again.',
  linkedInput: '"{0}" ({2} on node {1}) is connected to another node, so it cannot take a value.',
  unknownClass: 'Node {0} is a {1}, which this ComfyUI does not have. Install its custom node pack.',
  notOutputNode: 'Output "{0}" (node {1}) is not an output node.',
  wrongKind: '"{0}" is exposed as {1}, but that widget is {2}.',
  emptyLabel: 'An exposed {0} has no name.',
  severalPrompts: 'Only one text can be the main prompt; "{0}" is used.',
  unknownName: '"{0}" is not an input or parameter of this action.',
  missingValue: '"{0}" is required.',
  badValue: '"{0}" cannot take the value {1}.',
  noPrompt: 'This action has no main prompt.',
  maskWithoutImage: 'Mask "{0}" is painted over the selected image, but no other required image input takes that image. Add a Load Image node for the original image and tick it, or untick Mask.',
}

const ERRORS: ReadonlySet<ProblemCode> = new Set<ProblemCode>([
  'notJson', 'uiFormat', 'notApiFormat', 'noOutputs', 'missingNode', 'missingInput', 'linkedInput', 'notOutputNode', 'unknownName', 'missingValue', 'badValue',
])

export function problem(code: ProblemCode, ...params: Array<string | number>): Problem {
  const text = PROBLEM_TEXT[code].replace(/\{(\d+)\}/g, (m, i) => (i < params.length ? String(params[Number(i)]) : m))
  return { code, params, text, level: ERRORS.has(code) ? 'error' : 'warning' }
}

export function problemText(p: Problem, t?: Translate): string {
  if (!t) return p.text
  const key = `actionkit.problem.${p.code}`
  const text = t(key, ...p.params)
  return text === key ? p.text : text
}

export function readWorkflow(data: unknown): { graph: PromptGraph } | { problem: Problem } {
  let value = data
  if (typeof data === 'string') {
    try {
      value = JSON.parse(data)
    } catch {
      return { problem: problem('notJson') }
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { problem: problem('notApiFormat') }
  if ('nodes' in value && 'links' in value) return { problem: problem('uiFormat') }
  const nodes = Object.values(value as Record<string, unknown>)
  const valid = (n: unknown) => !!n && typeof n === 'object' && typeof (n as Record<string, unknown>).class_type === 'string'
    && !!(n as Record<string, unknown>).inputs && typeof (n as Record<string, unknown>).inputs === 'object'
  if (!nodes.length || !nodes.every(valid)) return { problem: problem('notApiFormat') }
  return { graph: value as PromptGraph }
}

export function checkAction(def: Pick<ActionDef, 'io' | 'workflow'> & Partial<Pick<ActionDef, 'nodes'>>, objectInfo?: ObjectInfo): Problem[] {
  const out: Problem[] = []
  const graph = def.workflow
  if (objectInfo) {
    for (const [id, node] of Object.entries(graph)) if (!objectInfo[node.class_type]) out.push(problem('unknownClass', id, node.class_type))
  }
  if (!def.io.outputs.length) out.push(problem('noOutputs'))
  for (const it of def.io.inputs) {
    const node = graph[it.node]
    if (!it.label.trim()) out.push(problem('emptyLabel', it.kind))
    if (!node || !isMatched(graph, def.nodes, it.node)) {
      out.push(problem('missingNode', it.label, it.node))
      continue
    }
    if (!isMatched(graph, def.nodes, it.node, it.input)) {
      out.push(problem('missingInput', it.label, it.node, it.input))
      continue
    }
    if (isLink(node.inputs[splitInput(it.input).input])) {
      out.push(problem('linkedInput', it.label, it.node, it.input))
      continue
    }
    const spec = widgetSpecOf(node, objectInfo?.[node.class_type], it.input)
    const kind = spec ? classifyWidget(spec) : null
    if (kind && kind !== it.kind) out.push(problem('wrongKind', it.label, it.kind, kind))
  }
  const prompts = def.io.inputs.filter((it) => it.kind === 'text' && it.prompt)
  if (prompts.length > 1) out.push(problem('severalPrompts', prompts[0].label))
  const mask = def.io.inputs.find((it) => it.role === 'mask')
  if (mask && !primaryInput(def.io)) out.push(problem('maskWithoutImage', mask.label))
  for (const o of def.io.outputs) {
    const node = graph[o.node]
    if (!o.label.trim()) out.push(problem('emptyLabel', o.kind))
    if (!node || !isMatched(graph, def.nodes, o.node)) out.push(problem('missingNode', o.label, o.node))
    else if (objectInfo?.[node.class_type] && !outputKindOf(node, objectInfo[node.class_type])) out.push(problem('notOutputNode', o.label, o.node))
  }
  return out
}
