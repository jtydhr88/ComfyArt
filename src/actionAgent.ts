import type { Editor } from 'tldraw'

import { describeAction, parseRunArgs } from './actionkit/agent'
import { inspectWorkflow, saveDraft, workflowFrom } from './actionkit/authoring'
import { primaryInput } from './actionkit/io'
import { unlink } from './actionkit/link'
import type { ActionDef } from './actionkit/types'
import { defaultValues } from './actionkit/values'
import { runAction, type Sources } from './actionRun'
import { shapeOf, type Args, type Handler } from './botLayout'
import { placeInChatFrame } from './chatFrame'
import { actionsAtom, deleteAction, findAction, objectInfo, placeOf, saveAction } from './customActions'
import { fileSrc } from './jobs'
import { ACTION_RULES } from './actionRules'
import { shapeKind } from './ui/actionState'

async function save(args: Args) {
  const old = args.action == null ? undefined : findAction(args.action)
  const { def, problems, unmatched } = saveDraft({ old, workflow: args.workflow, name: args.name, description: args.description, io: args.io }, await objectInfo())
  if (problems.some((p) => p.level === 'error')) return { saved: false, problems: problems.map((p) => p.text), ...(unmatched.length ? { unmatched } : {}) }
  await saveAction(args.workflow == null ? def : unlink(def))
  return { saved: true, action: describeAction(def), warnings: problems.map((p) => p.text) }
}

export async function customActionCommand(args: Args): Promise<object> {
  if (args.op === 'rules') return { rules: ACTION_RULES }
  if (args.op === 'inspect') return inspectWorkflow(workflowFrom(args.workflow), await objectInfo())
  if (args.op === 'save') return save(args)
  if (args.op === 'delete') {
    const def = findAction(args.action)
    await deleteAction(def.id)
    return { deleted: def.id, name: def.name }
  }
  throw new Error('op must be rules, inspect, save or delete')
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
