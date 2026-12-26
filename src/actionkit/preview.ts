import { isLink } from './catalog'
import { filmOutput, filmPrompt, type Film } from './film'
import type { PromptGraph } from './types'

export type Fetcher = (path: string, init?: RequestInit) => Promise<Response>

export interface FilmFrame {
  path: string
  t: number
  duration: number
}

const ROOT = '/code2video'
const RENDER = 'C2V_RenderComposition'

interface Described {
  id: string | null
  duration: number
  issues: Array<{ message: string }>
  poster: { t: number } | null
}

async function json<T>(get: Fetcher, path: string, init?: RequestInit): Promise<T> {
  const res = await get(path, init)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.message ?? `${path} failed: ${res.status}`)
  return body as T
}

export async function hasFilmNodes(get: Fetcher): Promise<boolean> {
  return RENDER in await json<object>(get, `/object_info/${RENDER}`)
}

const byName = (a: [string, unknown], b: [string, unknown]) => a[0].localeCompare(b[0], 'en', { numeric: true })

export function renderNodes(graph: PromptGraph, from: string): string[] {
  const node = graph[from]
  if (!node) return []
  if (node.class_type === RENDER) return [from]
  const upstream = Object.entries(node.inputs).filter(([, v]) => isLink(v)).sort(byName)
  return [...new Set(upstream.flatMap(([, v]) => renderNodes(graph, String((v as [string, number])[0]))))]
}

function describe(get: Fetcher, prompt: PromptGraph, node: string): Promise<Described> {
  return json(get, `${ROOT}/describe`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, node }) })
}

export async function filmFrame(get: Fetcher, film: Film, at: number | undefined, side: number): Promise<FilmFrame> {
  const prompt = filmPrompt(film)
  const nodes = renderNodes(prompt, filmOutput(film))
  const parts: Described[] = []
  for (const node of nodes) parts.push(await describe(get, prompt, node))
  const bad = parts.find((p) => !p.id)
  if (bad || !parts.length) throw new Error(bad?.issues[0]?.message ?? 'the film has nothing to show')
  const t = at ?? parts[0].poster?.t ?? 0
  let start = 0
  let part = parts[0]
  for (const next of parts.slice(1)) {
    if (t < start + part.duration) break
    start += part.duration
    part = next
  }
  const local = Math.round((t - start) * 1000) / 1000
  const clear = prompt[nodes[parts.indexOf(part)]].inputs.transparent === true ? '&fmt=webp&alpha=1' : ''
  return { path: `${ROOT}/preview/${part.id}/frame?t=${local}&max_side=${Math.round(side)}${clear}`, t, duration: parts.reduce((n, p) => n + p.duration, 0) }
}

export function latest<A extends unknown[], R>(run: (...args: A) => Promise<R>): (...args: A) => Promise<R | null> {
  let busy = false
  let next: { args: A; resolve: (result: Promise<R> | null) => void } | null = null
  const start = async (args: A): Promise<R> => {
    busy = true
    try {
      return await run(...args)
    } finally {
      busy = false
      const waiting = next
      next = null
      waiting?.resolve(start(waiting.args))
    }
  }
  return (...args) => {
    if (!busy) return start(args)
    next?.resolve(null)
    return new Promise((resolve) => { next = { args, resolve } })
  }
}
