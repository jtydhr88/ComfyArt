import { atom } from 'tldraw'

import type { PromptGraph } from './comfy'
import { call } from './projects'
import { hashesOf, type SourceList, type WorkflowLink } from './sourceLinks'

export const hashesAtom = atom<Record<string, string>>('source hashes', {})
export const workflowLinksAtom = atom<WorkflowLink[]>('workflow links', [])

export async function loadSources() {
  const body = await call<SourceList>('/comfyart/sources')
  hashesAtom.set(hashesOf(body?.sources ?? []))
  workflowLinksAtom.set(body?.workflows ?? [])
}

export const sourceGraph = (path: string) => call<PromptGraph>(`/comfyart/sources/graph?${new URLSearchParams({ path })}`)
