import { assignSlots, isMediaKind } from './io'
import { hasInput, readInput, splitInput } from './jsonInput'
import type {
  ActionDef, ActionInput, ActionIo, ActionOutput, ActionSource, NodeFingerprint, OutputNode, PromptGraph, Widget,
} from './types'
import { coerce } from './values'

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
  source?: ActionSource
}

export function createAction(spec: NewAction): ActionDef {
  const def: ActionDef = {
    version: 1, id: spec.id ?? newActionId(), name: spec.name, io: spec.io, workflow: spec.workflow, nodes: fingerprintsOf(spec.workflow, spec.io),
  }
  if (spec.description) def.description = spec.description
  if (spec.icon) def.icon = spec.icon
  if (spec.keepSeeds) def.keepSeeds = true
  if (spec.source) def.source = spec.source
  return def
}

export function withIo(def: ActionDef, io: ActionIo): ActionDef {
  const nodes = fingerprintsOf(def.workflow, io, def.nodes)
  const added = new Set([
    ...io.inputs.filter((it) => !def.io.inputs.some((p) => p.node === it.node && p.input === it.input)),
    ...io.outputs.filter((o) => !def.io.outputs.some((p) => p.node === o.node)),
  ].map((it) => it.node))
  for (const node of Object.keys(nodes)) {
    if (def.nodes[node] && !added.has(node) && !isMatched(def.workflow, def.nodes, node)) nodes[node] = def.nodes[node]
  }
  return { ...def, io, nodes }
}

function pointedAt(def: ActionDef, io: ActionIo, node: string): ActionDef {
  const next = withIo(def, io)
  return { ...next, nodes: { ...next.nodes, [node]: fingerprintOf(def.workflow, node)! } }
}

export function retargetInput(def: ActionDef, index: number, w: Widget): ActionDef {
  const next: ActionInput = { ...def.io.inputs[index], node: w.node, input: w.input }
  if (!isMediaKind(next.kind)) {
    next.ptype = w.ptype
    next.props = w.props
    next.default = w.value
    if (next.random && w.ptype !== 'INT') next.random = false
  }
  const inputs = def.io.inputs.map((it, i) => (i === index ? next : it))
  return pointedAt(def, assignSlots({ inputs, outputs: def.io.outputs }), w.node)
}

export function retargetOutput(def: ActionDef, index: number, n: OutputNode): ActionDef {
  const outputs = def.io.outputs.map((o, i) => {
    if (i !== index) return o
    return { ...o, node: n.node, kind: o.kind === 'images' && n.kind === 'image' ? o.kind : n.kind }
  })
  return pointedAt(def, { inputs: def.io.inputs, outputs }, n.node)
}

export interface RebindResult {
  def: ActionDef
  unmatched: ActionInput[]
  unmatchedOutputs: ActionOutput[]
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
  const ofClass = (ids: string[], kind: string, classOf: (id: string) => string) => ids.filter((id) => classOf(id) === kind)
  for (const old of olds.filter((id) => !map.has(id))) {
    const kind = def.nodes[old].class_type
    const lost = ofClass(olds.filter((id) => !map.has(id)), kind, (id) => def.nodes[id].class_type)
    const free = ofClass(Object.keys(graph).filter((id) => !taken.has(id)), kind, (id) => graph[id].class_type)
    if (lost.length === 1 && free.length === 1) claim(old, free[0])
  }
  return map
}

export function rebind(def: ActionDef, graph: PromptGraph): RebindResult {
  const map = matchNodes(def, graph)
  const unmatched: ActionInput[] = []
  const unmatchedOutputs: ActionOutput[] = []
  const inputs = def.io.inputs.map((it) => {
    const node = map.get(it.node)
    if (!node || !hasInput(graph[node].inputs, it.input)) {
      unmatched.push(it)
      return it
    }
    const value = isMediaKind(it.kind) ? undefined : coerce(it, readInput(graph[node].inputs, it.input))
    return value === undefined || Array.isArray(graph[node].inputs[splitInput(it.input).input]) ? { ...it, node } : { ...it, node, default: value }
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
  return { def: { ...def, workflow: graph, io, nodes }, unmatched, unmatchedOutputs }
}
