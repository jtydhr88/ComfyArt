import type { Film } from './film'
import { isMediaKind } from './io'
import { readInput } from './jsonInput'
import { renderNodes } from './preview'
import type { ActionDef, PromptGraph } from './types'

export function actionFilm(def: ActionDef, graph: PromptGraph): Film | null {
  const out = def.io.outputs.find((o) => o.kind === 'video')
  if (!out || !renderNodes(graph, out.node).length) return null
  const inputs = def.io.inputs.filter((it) => graph[it.node]).map((it) => {
    const { random: _, prompt: __, ...field } = it
    return { ...field, default: readInput(graph[it.node].inputs, it.input), ...(isMediaKind(it.kind) ? { required: false } : {}) }
  })
  return { film: '', title: def.name, workflow: graph, io: { inputs, outputs: [out] }, values: {} }
}
