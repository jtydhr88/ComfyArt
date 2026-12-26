import { isLink, isRequiredInput } from './catalog'
import { isMediaKind } from './io'
import { writeInput } from './jsonInput'
import type { ActionDef, ActionValues, ObjectInfo, OutputKind, PromptGraph } from './types'
import { coerce, isRandom, randomSeed, valueFor } from './values'

export interface BuildOptions {
  objectInfo?: ObjectInfo
  random?: () => number
}

export interface BuildResult {
  graph: PromptGraph
  outputs: Array<{ node: string; kind: OutputKind }>
  missing: string[]
}

const SEED_INPUTS = ['seed', 'noise_seed']

const slotId = (node: string, input: string) => `${node}\u0000${input}`

function cascadePlan(graph: PromptGraph, root: string, keep: Set<string>, objectInfo?: ObjectInfo): Set<string> | null {
  const dropped = new Set<string>()
  const stack = [root]
  while (stack.length) {
    const id = stack.pop()!
    if (dropped.has(id) || !graph[id]) continue
    if (keep.has(id)) return null
    dropped.add(id)
    for (const [cid, node] of Object.entries(graph)) {
      if (dropped.has(cid)) continue
      const needs = Object.entries(node.inputs).some(([name, v]) => isLink(v) && String(v[0]) === id && isRequiredInput(objectInfo?.[node.class_type], name))
      if (needs) stack.push(cid)
    }
  }
  return dropped
}

function dropDangling(graph: PromptGraph, pruned: Set<string>): void {
  for (const node of Object.values(graph)) {
    for (const [k, v] of Object.entries(node.inputs)) if (isLink(v) && pruned.has(String(v[0]))) delete node.inputs[k]
  }
}

function keepReachable(graph: PromptGraph, roots: string[]): void {
  const keep = new Set<string>()
  const stack = [...roots]
  while (stack.length) {
    const id = stack.pop()!
    if (keep.has(id) || !graph[id]) continue
    keep.add(id)
    for (const v of Object.values(graph[id].inputs)) if (isLink(v)) stack.push(String(v[0]))
  }
  for (const id of Object.keys(graph)) if (!keep.has(id)) delete graph[id]
}

export function buildPrompt(def: Pick<ActionDef, 'io' | 'workflow' | 'keepSeeds'>, values: ActionValues, options: BuildOptions = {}): BuildResult {
  const graph: PromptGraph = JSON.parse(JSON.stringify(def.workflow))
  const random = options.random ?? Math.random
  const missing: string[] = []
  const empty = new Set<string>()
  const filled = new Set<string>()
  for (const it of def.io.inputs) {
    const node = graph[it.node]
    if (!node) continue
    if (isMediaKind(it.kind)) {
      const v = coerce(it, values[it.key]) ?? coerce(it, it.default)
      if (v !== undefined) {
        writeInput(node.inputs, it.input, v)
        filled.add(it.node)
      } else if (it.required) missing.push(it.label)
      else empty.add(it.node)
      continue
    }
    if (isRandom(it, values)) {
      node.inputs[it.input] = randomSeed(random)
      continue
    }
    const v = coerce(it, valueFor(it, values))
    if (it.required && (v === undefined || v === '')) missing.push(it.label)
    else if (v !== undefined) writeInput(node.inputs, it.input, v)
  }
  const exposed = new Set(def.io.inputs.map((it) => slotId(it.node, it.input)))
  for (const [id, node] of def.keepSeeds ? [] : Object.entries(graph)) {
    for (const k of SEED_INPUTS) if (typeof node.inputs[k] === 'number' && !exposed.has(slotId(id, k))) node.inputs[k] = randomSeed(random)
  }
  const outputIds = def.io.outputs.map((o) => o.node).filter((id) => graph[id])
  const keep = new Set(outputIds)
  const pruned = new Set<string>()
  for (const root of [...empty].filter((id) => !filled.has(id)).sort()) {
    const plan = pruned.has(root) ? null : cascadePlan(graph, root, keep, options.objectInfo)
    if (!plan) continue
    for (const id of plan) {
      delete graph[id]
      pruned.add(id)
    }
  }
  if (pruned.size) dropDangling(graph, pruned)
  if (outputIds.length) keepReachable(graph, outputIds)
  return { graph, outputs: def.io.outputs.filter((o) => graph[o.node]).map((o) => ({ node: o.node, kind: o.kind })), missing }
}
