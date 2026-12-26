import { assignSlots, inputKey } from './io'
import { hasInput } from './jsonInput'
import type { ActionDef, ActionInput, ActionIo, ActionOutput, NodeFingerprint, PromptGraph } from './types'

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

export function newActionId(random: () => number = Math.random): string {
  let id = ''
  for (let i = 0; i < 10; i++) id += ID_CHARS[Math.floor(random() * ID_CHARS.length)]
  return id
}

export const fingerprintOf = (graph: PromptGraph, node: string): NodeFingerprint | undefined =>
  graph[node] ? { class_type: graph[node].class_type, title: graph[node]._meta?.title ?? '' } : undefined

export function fingerprintsOf(graph: PromptGraph, io: ActionIo, previous: Record<string, NodeFingerprint> = {}): Record<string, NodeFingerprint> {
  const out: Record<string, NodeFingerprint> = {}
  for (const node of [...io.inputs.map((it) => it.node), ...io.outputs.map((o) => o.node)]) {
    const print = fingerprintOf(graph, node) ?? previous[node]
    if (print) out[node] = print
  }
  return out
}

export interface NewAction {
  name: string
  workflow: PromptGraph
  io: ActionIo
  description?: string
  icon?: string
  id?: string
  keepSeeds?: boolean
}

export function createAction(spec: NewAction): ActionDef {
  const def: ActionDef = {
    version: 1, id: spec.id ?? newActionId(), name: spec.name, io: spec.io, workflow: spec.workflow, nodes: fingerprintsOf(spec.workflow, spec.io),
  }
  if (spec.description) def.description = spec.description
  if (spec.icon) def.icon = spec.icon
  if (spec.keepSeeds) def.keepSeeds = true
  return def
}

export function withIo(def: ActionDef, io: ActionIo): ActionDef {
  return { ...def, io, nodes: fingerprintsOf(def.workflow, io, def.nodes) }
}

export interface RebindResult {
  def: ActionDef
  unmatched: ActionInput[]
  unmatchedOutputs: ActionOutput[]
  keys: Record<string, string>
}

const same = (a: NodeFingerprint, b: NodeFingerprint) => a.class_type === b.class_type && a.title === b.title

export function isMatched(graph: PromptGraph, nodes: Record<string, NodeFingerprint> | undefined, node: string, input?: string): boolean {
  const now = graph[node]
  if (!now || (nodes?.[node] && nodes[node].class_type !== now.class_type)) return false
  return input === undefined || hasInput(now.inputs, input)
}

function matchNodes(def: ActionDef, graph: PromptGraph): Map<string, string> {
  const map = new Map<string, string>()
  const taken = new Set<string>()
  const olds = Object.keys(def.nodes)
  const claim = (old: string, id: string) => {
    map.set(old, id)
    taken.add(id)
  }
  for (const old of olds) {
    const now = fingerprintOf(graph, old)
    if (now && same(now, def.nodes[old])) claim(old, old)
  }
  for (const old of olds) {
    if (map.has(old)) continue
    const hits = Object.keys(graph).filter((id) => !taken.has(id) && same(fingerprintOf(graph, id)!, def.nodes[old]))
    if (hits.length === 1) claim(old, hits[0])
  }
  for (const old of olds) {
    if (!map.has(old) && !taken.has(old) && graph[old]?.class_type === def.nodes[old].class_type) claim(old, old)
  }
  return map
}

export function rebind(def: ActionDef, graph: PromptGraph): RebindResult {
  const map = matchNodes(def, graph)
  const unmatched: ActionInput[] = []
  const unmatchedOutputs: ActionOutput[] = []
  const keys: Record<string, string> = {}
  const inputs = def.io.inputs.map((it) => {
    const node = map.get(it.node)
    if (!node || !hasInput(graph[node].inputs, it.input)) {
      unmatched.push(it)
      return it
    }
    const key = inputKey(node, it.input)
    if (key !== it.key) keys[it.key] = key
    return { ...it, node }
  })
  const outputs = def.io.outputs.map((o) => {
    const node = map.get(o.node)
    if (!node) unmatchedOutputs.push(o)
    return node ? { ...o, node } : o
  })
  const io = assignSlots({ inputs, outputs })
  const nodes: Record<string, NodeFingerprint> = {}
  for (const it of [...unmatched, ...unmatchedOutputs]) if (def.nodes[it.node]) nodes[it.node] = def.nodes[it.node]
  for (const now of map.values()) nodes[now] = fingerprintOf(graph, now)!
  return { def: { ...def, workflow: graph, io, nodes }, unmatched, unmatchedOutputs, keys }
}
