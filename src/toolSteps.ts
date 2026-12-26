import type { BotBlock } from './bot'

export const toolName = (name = '') => name.replace(/^mcp__\w+__/, '')

export function markProgress(blocks: BotBlock[], name: string, input: object, progress: string): BotBlock[] {
  const done = new Set(blocks.filter((b) => b.type === 'tool_result').map((b) => b.id))
  const running = blocks.filter((b) => b.type === 'tool_use' && !done.has(b.id) && toolName(b.name) === name && JSON.stringify(b.input ?? {}) === JSON.stringify(input)).at(-1)
  return blocks.map((b) => (b === running ? { ...b, progress } : b))
}

export const framesOf = (progress = '') => /frame (\d+) of (\d+)$/.exec(progress)?.slice(1) ?? null

export const isRefused = (use: BotBlock, result: BotBlock | undefined, label: string) =>
  result?.status === 'error' && !use.name?.startsWith('mcp__') && label === toolName(use.name)
