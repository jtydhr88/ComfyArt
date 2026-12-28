import type { BotBlock } from './bot'

export const toolName = (name = '') => name.replace(/^mcp__\w+__/, '')

export function markProgress(blocks: BotBlock[], name: string, input: object, progress: string): BotBlock[] {
  const done = new Set(blocks.filter((b) => b.type === 'tool_result').map((b) => b.id))
  const running = blocks.filter((b) => b.type === 'tool_use' && !done.has(b.id) && toolName(b.name) === name && JSON.stringify(b.input ?? {}) === JSON.stringify(input)).at(-1)
  return blocks.map((b) => (b === running ? { ...b, progress } : b))
}

export interface SubAgent { name: string; text: string; state: 'run' | 'done' | 'fail' }

export function subAgentsOf(use: BotBlock, result?: BotBlock): SubAgent[] {
  if (toolName(use.name) !== 'run_subagents' || !Array.isArray(use.input?.agents)) return []
  let done: { status: string; reply?: string; error?: string }[] = []
  try { done = JSON.parse(result?.text ?? '').agents ?? [] } catch { }
  return use.input.agents.filter((a) => a?.task?.trim()).map((a, i) => ({
    name: a.name ?? '',
    text: done[i]?.reply || done[i]?.error || a.task,
    state: !result ? 'run' : done[i]?.status === 'done' ? 'done' : 'fail',
  }))
}

export const framesOf = (progress = '') => /frame (\d+) of (\d+)$/.exec(progress)?.slice(1) ?? null

export const isRefused = (use: BotBlock, result: BotBlock | undefined, label: string) =>
  result?.status === 'error' && !use.name?.startsWith('mcp__') && label === toolName(use.name)
