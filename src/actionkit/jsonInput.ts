import type { PromptNode } from './types'

type Inputs = PromptNode['inputs']

const MARK = '#/'

export const inputName = (input: string, path: string[]): string =>
  `${input}#${path.map((k) => `/${k.replaceAll('~', '~0').replaceAll('/', '~1')}`).join('')}`

export function splitInput(name: string): { input: string; path: string[] } {
  const at = name.indexOf(MARK)
  if (at < 0) return { input: name, path: [] }
  return { input: name.slice(0, at), path: name.slice(at + MARK.length).split('/').map((k) => k.replaceAll('~1', '/').replaceAll('~0', '~')) }
}

function parsed(inputs: Inputs, input: string): Record<string, unknown> {
  const text = inputs[input]
  const data: unknown = typeof text === 'string' && text.trim() ? JSON.parse(text) : {}
  if (!data || typeof data !== 'object' || Array.isArray(data) || Array.isArray(text)) throw new Error(`input ${input} does not hold a JSON object`)
  return data as Record<string, unknown>
}

const child = (at: unknown, key: string): unknown =>
  (at && typeof at === 'object' && Object.hasOwn(at, key) ? (at as Record<string, unknown>)[key] : undefined)

export function readInput(inputs: Inputs, name: string): unknown {
  const { input, path } = splitInput(name)
  if (!path.length) return inputs[input]
  try {
    return path.reduce(child, parsed(inputs, input) as unknown)
  } catch {
    return undefined
  }
}

export function hasInput(inputs: Inputs, name: string): boolean {
  return Object.hasOwn(inputs, name) || (name.includes(MARK) && readInput(inputs, name) !== undefined)
}

export function writeInput(inputs: Inputs, name: string, value: unknown): void {
  const { input, path } = splitInput(name)
  if (!path.length) {
    inputs[input] = value
    return
  }
  if (readInput(inputs, name) === value) return
  const data = parsed(inputs, input)
  let at = data
  for (const key of path.slice(0, -1)) at = (at[key] ??= {}) as Record<string, unknown>
  at[path[path.length - 1]] = value
  inputs[input] = JSON.stringify(data)
}
