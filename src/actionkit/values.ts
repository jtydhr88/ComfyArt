import { isMediaKind } from './io'
import type { ActionDef, ActionInput, ActionValues } from './types'

export const randomKey = (key: string): string => `${key}.random`

export const randomSeed = (random: () => number = Math.random): number => Math.floor(random() * 2 ** 31)

function asNumber(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? n : undefined
}

function asBoolean(raw: unknown): boolean | undefined {
  if (typeof raw === 'boolean') return raw
  if (typeof raw === 'number') return raw !== 0
  const s = String(raw ?? '').trim().toLowerCase()
  if (s === 'true' || s === '1' || s === 'yes' || s === 'on') return true
  if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false
  return undefined
}

function asChoice(input: ActionInput, raw: unknown): string | number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined
  const values = input.props?.values ?? []
  const hit = values.find((v) => String(v) === String(raw)) ?? values.find((v) => String(v).toLowerCase() === String(raw).toLowerCase())
  return hit ?? (typeof raw === 'number' ? raw : String(raw))
}

export function coerce(input: ActionInput, raw: unknown): unknown {
  if (isMediaKind(input.kind)) return typeof raw === 'string' && raw ? raw : undefined
  if (raw === null || raw === undefined) return undefined
  switch (input.ptype) {
    case 'INT': {
      const n = asNumber(raw)
      return n === undefined ? undefined : Math.round(n)
    }
    case 'FLOAT': return asNumber(raw)
    case 'BOOLEAN': return asBoolean(raw)
    case 'COMBO': return asChoice(input, raw)
    default: return typeof raw === 'object' ? JSON.stringify(raw) : String(raw)
  }
}

export function fits(it: ActionInput, value: unknown): boolean {
  const { values, min = -Infinity, max = Infinity } = it.props ?? {}
  if (it.ptype === 'COMBO') return !!values?.some((v) => v === value)
  return typeof value !== 'number' || (value >= min && value <= max)
}

export function defaultValues(def: Pick<ActionDef, 'io'>): ActionValues {
  const out: ActionValues = {}
  for (const it of def.io.inputs) {
    if (isMediaKind(it.kind)) continue
    if (it.default !== undefined) out[it.key] = it.default
    if (it.random) out[randomKey(it.key)] = true
  }
  return out
}

export function valueFor(input: ActionInput, values: ActionValues): unknown {
  return values[input.key] !== undefined ? values[input.key] : input.default
}

export function isRandom(input: ActionInput, values: ActionValues): boolean {
  if (!input.random) return false
  const flag = values[randomKey(input.key)]
  return flag === undefined ? true : Boolean(flag)
}
