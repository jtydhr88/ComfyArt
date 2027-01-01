import type { ActionDef, ActionSource, ObjectInfo, PromptGraph } from '../actionkit/types'
import { PICKED_ACTIONS, WORKFLOW_CONFIG, WORKFLOW_DIR, type CustomAction } from '../customMarkers'
import type { SourceList } from '../sourceLinks'
import type { ComfyApi } from './host'

const userFile = (path: string) => `/userdata/${encodeURIComponent(path)}`

const jsonBody = (body: unknown): RequestInit => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export function serverOf(api: ComfyApi) {
  async function ask<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const res = await api.fetchApi(path, { method, cache: 'no-store', ...(body === undefined ? {} : jsonBody(body)) })
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(data?.error ?? `${path}: ${res.status}`)
    return data as T
  }

  const readUser = <T>(path: string) => ask<T | null>(`/comfyart${userFile(path)}`)

  const readWorkflow = (feature: string, file: string) => readUser<PromptGraph>(`${WORKFLOW_DIR}/${feature}/${file}`)

  const saveWorkflow = (feature: string, file: string, graph: PromptGraph, source?: ActionSource) =>
    ask(`/comfyart/custom-workflows/${feature}/${encodeURIComponent(file)}${source ? `?${new URLSearchParams({ ...source })}` : ''}`, 'PUT', graph)

  async function pickForTool(feature: CustomAction, file: string) {
    if (PICKED_ACTIONS.includes(feature)) return
    const picked = await readUser<Record<string, string>>(WORKFLOW_CONFIG)
    await ask(`${userFile(WORKFLOW_CONFIG)}?overwrite=true&full_info=false`, 'POST', { ...picked, [feature]: file })
  }

  return {
    sources: () => ask<SourceList>('/comfyart/sources'),
    actions: async () => (await ask<{ actions: ActionDef[] }>('/comfyart/custom-actions')).actions,
    objectInfo: () => ask<ObjectInfo>('/object_info'),
    saveAction: (def: ActionDef) => ask(`/comfyart/custom-actions/${def.id}`, 'PUT', def),
    push: async (path: string, graph: PromptGraph) => (await ask<{ hash: string }>(`/comfyart/sources?${new URLSearchParams({ path })}`, 'PUT', graph)).hash,
    move: (from: string, to: string) => ask('/comfyart/sources/move', 'POST', { from, to }),
    readWorkflow,
    saveWorkflow,
    addWorkflow: async (feature: CustomAction, file: string, graph: PromptGraph, source: ActionSource) => {
      await pickForTool(feature, file)
      await saveWorkflow(feature, file, graph, source)
    },
    unlinkWorkflow: async (feature: string, file: string) => {
      const graph = await readWorkflow(feature, file)
      if (graph) await saveWorkflow(feature, file, graph)
    },
  }
}
