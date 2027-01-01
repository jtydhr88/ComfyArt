import { loadActions } from './customActions'
import { loadCustomWorkflows } from './customWorkflows'
import { loadSources, workflowLinksAtom } from './sources'
import { onComfyEvent, onReconnect } from './ws'

async function refresh() {
  const before = workflowLinksAtom.get().map((w) => JSON.stringify(w))
  await Promise.all([loadSources(), loadActions()])
  if (workflowLinksAtom.get().some((w) => !before.includes(JSON.stringify(w)))) await loadCustomWorkflows()
}

export function watchSources() {
  const update = () => void refresh().catch(() => {})
  const stops = [onComfyEvent('comfyart.sources', update), onReconnect(update)]
  return () => { for (const stop of stops) stop() }
}
