import type { Editor } from 'tldraw'

import { describeAction, parseRunArgs } from './actionkit/agent'
import { completeIo, outputNodesOf, widgetsOf } from './actionkit/catalog'
import { checkAction, readWorkflow } from './actionkit/check'
import { primaryInput } from './actionkit/io'
import { suggestIo } from './actionkit/markers'
import { createAction } from './actionkit/rebind'
import type { ActionDef, PromptGraph } from './actionkit/types'
import { defaultValues } from './actionkit/values'
import { runAction, type Sources } from './actionRun'
import { shapeOf, type Args, type Handler } from './botLayout'
import { placeInChatFrame } from './chatFrame'
import { actionsAtom, deleteAction, findAction, objectInfo, placeOf, saveAction } from './customActions'
import { fileSrc } from './jobs'
import { actionRulesText } from './actionRules'
import { shapeKind } from './ui/actionState'

function workflowOf(raw: unknown): PromptGraph {
  const read = readWorkflow(raw)
  if ('problem' in read) throw new Error(read.problem.text)
  return read.graph
}

async function inspect(args: Args) {
  const graph = workflowOf(args.workflow)
  const info = await objectInfo()
  return {
    widgets: widgetsOf(graph, info).map((w) => ({ node: w.node, input: w.input, title: w.title, kind: w.kind, type: w.ptype, value: w.value, ...w.props })),
    outputs: outputNodesOf(graph, info).map((n) => ({ node: n.node, title: n.title, kind: n.kind })),
    suggested: suggestIo(graph, info),
    missing_nodes: [...new Set(Object.values(graph).map((n) => n.class_type).filter((c) => !info[c]))],
  }
}

async function save(args: Args) {
  const existing = args.id ? findAction(args.id) : null
  const workflow = args.workflow != null ? workflowOf(args.workflow) : existing?.workflow
  if (!workflow) throw new Error('give workflow (API-format JSON)')
  const name = String(args.name ?? existing?.name ?? '').trim()
  if (!name) throw new Error('give a short name for the action')
  const info = await objectInfo()
  const io = args.io != null ? completeIo(args.io, workflow, info) : args.workflow == null && existing ? existing.io : suggestIo(workflow, info)
  const description = args.description != null ? String(args.description) : existing?.description
  const def = createAction({ id: existing?.id, name, workflow, io, description })
  const problems = checkAction(def, info)
  const errors = problems.filter((p) => p.level === 'error').map((p) => p.text)
  const warnings = problems.filter((p) => p.level === 'warning').map((p) => p.text)
  if (errors.length) return { saved: false, errors, warnings }
  await saveAction(def)
  return { saved: true, id: def.id, place: placeOf(def), warnings }
}

export async function customActionCommand(args: Args): Promise<object> {
  if (args.action === 'rules') return { rules: actionRulesText() }
  if (args.action === 'inspect') return inspect(args)
  if (args.action === 'save') return save(args)
  if (args.action === 'delete') {
    const def = findAction(args.id ?? args.name)
    await deleteAction(def.id)
    return { deleted: def.id }
  }
  throw new Error('action must be rules, inspect, save or delete')
}

function sourcesOf(editor: Editor, def: ActionDef, inputs: Record<string, unknown>): Sources {
  const sources: Sources = {}
  for (const [key, id] of Object.entries(inputs)) {
    const input = def.io.inputs.find((it) => it.key === key)!
    const shape = shapeOf(editor, id)
    const src = fileSrc(editor, shape)
    if (shapeKind(shape) !== input.kind || !src) throw new Error(`"${input.label}" takes shapes of kind ${input.kind}; ${shape.id} is a ${shape.type}`)
    sources[key] = src
  }
  return sources
}

export const ACTION_HANDLERS: Record<string, Handler> = {
  list_actions: () => ({ actions: actionsAtom.get().map((def) => ({ ...describeAction(def), place: placeOf(def) })) }),
  run_action: (editor, args, onError, chat) => {
    const def = findAction(args.action)
    const parsed = parseRunArgs(def, { inputs: args.inputs, params: args.params, prompt: args.prompt })
    const errors = parsed.problems.filter((p) => p.level === 'error')
    if (errors.length) throw new Error(errors.map((p) => p.text).join(' '))
    const sources = sourcesOf(editor, def, parsed.inputs)
    const primary = primaryInput(def.io)
    const beside = primary ? shapeOf(editor, parsed.inputs[primary.key]) : undefined
    const holder = runAction(editor, def, { values: { ...defaultValues(def), ...parsed.values }, sources }, onError, { beside, quiet: true })
    if (!beside && chat) placeInChatFrame(editor, holder, chat)
    return { ids: [holder], warnings: parsed.problems.map((p) => p.text), note: 'call wait_generation with these ids' }
  },
  custom_action: (_editor, args) => customActionCommand(args),
}
