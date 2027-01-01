import { rebind, type RebindResult } from './rebind'
import type { ActionDef, PromptGraph } from './types'

export const linkedTo = (actions: ActionDef[], path: string): ActionDef[] => actions.filter((def) => def.source?.path === path)

export function isStale(def: ActionDef, sources: Record<string, string>): boolean {
  const hash = def.source && sources[def.source.path]
  return !!hash && hash !== def.source?.hash
}

export const linkTo = (def: ActionDef, path: string, hash: string): ActionDef => ({ ...def, source: { path, hash } })

export function unlink(def: ActionDef): ActionDef {
  const { source, ...rest } = def
  return rest
}

export function relink(def: ActionDef, graph: PromptGraph, hash: string): RebindResult {
  const next = rebind(def, graph)
  return def.source ? { ...next, def: linkTo(next.def, def.source.path, hash) } : next
}
