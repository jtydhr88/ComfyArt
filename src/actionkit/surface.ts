import { isMediaKind, primaryInput, primaryOutput } from './io'
import type { ActionDef, ActionInput, InputKind, MediaKind, OutputKind, Surface } from './types'

export function requiredMedia(def: Pick<ActionDef, 'io'>): ActionInput[] {
  return def.io.inputs.filter((it) => isMediaKind(it.kind) && it.required)
}

export function surfaceOf(def: Pick<ActionDef, 'io'>): Surface {
  const n = requiredMedia(def).length
  return n === 0 ? 'model' : n === 1 ? 'tool' : 'node'
}

export function acceptsKind(def: Pick<ActionDef, 'io'>, kind: MediaKind): boolean {
  return primaryInput(def.io)?.kind === kind
}

export function resultKind(kind: OutputKind | undefined): Exclude<OutputKind, 'images'> | undefined {
  return kind === 'images' ? 'image' : kind
}

export function producesKind(def: Pick<ActionDef, 'io'>, kind: Exclude<OutputKind, 'images'>): boolean {
  return resultKind(primaryOutput(def.io)?.kind) === kind
}

export function inputsOfKind(def: Pick<ActionDef, 'io'>, kind: Exclude<InputKind, 'param'>): ActionInput[] {
  return def.io.inputs.filter((it) => it.kind === kind).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
}
