import { checkAction } from '../actionkit/check'
import { isStale, relink } from '../actionkit/link'
import { fingerprintsOf } from '../actionkit/rebind'
import type { ActionDef, ActionSource, ObjectInfo, PromptGraph } from '../actionkit/types'
import { checkWorkflow, type CustomAction } from '../customMarkers'
import { hashesOf, isStaleLink, type WorkflowLink } from '../sourceLinks'
import type { ComfyApi, ComfyApp, EditorWorkflow, WorkflowStore } from './host'
import { serverOf } from './server'
import { createStore } from './store'
import { placeableIds, setTitles } from './titles'

interface LinkState {
  workflow: { path: string; name: string } | null
  actions: ActionDef[]
  sources: Record<string, string>
  workflows: WorkflowLink[]
}

const plain = (graph: PromptGraph): PromptGraph => JSON.parse(JSON.stringify(graph, (_, value: unknown) => (value === undefined ? null : value)))

const report = (e: unknown) => console.error('ComfyArt:', e)

export function staleCount({ workflow, actions, sources, workflows }: LinkState): number {
  const here = (path?: string) => path === workflow?.path
  return actions.filter((def) => def.source && here(def.source.path) && isStale(def, sources)).length + workflows.filter((w) => here(w.path) && isStaleLink(w, sources)).length
}

export type Links = ReturnType<typeof createLinks>

export function createLinks(app: ComfyApp, api: ComfyApi) {
  const server = serverOf(api)
  const store = createStore<LinkState>({ workflow: null, actions: [], sources: {}, workflows: [] })
  const capture = async () => plain((await app.graphToPrompt()).output)
  const placeable = (graph: PromptGraph) => placeableIds(app.rootGraph, Object.keys(graph))
  let queue: Promise<unknown> = Promise.resolve()
  const enqueue = (job: () => Promise<unknown>) => { queue = queue.then(job).catch(report) }

  async function load() {
    const [{ sources, workflows }, actions] = await Promise.all([server.sources(), server.actions()])
    store.set({ sources: hashesOf(sources), workflows, actions })
  }

  async function refreshAction(def: ActionDef, graph: PromptGraph, hash: string, objectInfo: ObjectInfo) {
    const next = relink({ ...def, nodes: fingerprintsOf(graph, def.io, def.nodes) }, graph, hash)
    const settled = !next.unmatched.length && !next.unmatchedOutputs.length && !checkAction(next.def, objectInfo).some((p) => p.level === 'error')
    if (settled) await server.saveAction(next.def)
  }

  async function refreshWorkflow({ action, file, path }: WorkflowLink, graph: PromptGraph, hash: string) {
    if (!checkWorkflow(graph, action as CustomAction).errors.length) await server.saveWorkflow(action, file, graph, { path, hash })
  }

  async function retitle(path: string, titles: Record<string, string>, objectInfo: ObjectInfo, own?: WorkflowLink) {
    if (!Object.keys(titles).length) return
    const before = await server.push(path, await capture())
    const synced = (source?: ActionSource) => source?.path === path && source.hash === before
    const { actions, workflows } = store.get()
    setTitles(app.rootGraph, titles)
    await app.extensionManager!.command.execute('Comfy.SaveWorkflow')
    const graph = await capture()
    const hash = await server.push(path, graph)
    for (const def of actions.filter((a) => synced(a.source))) await refreshAction(def, graph, hash, objectInfo).catch(report)
    const others = workflows.filter((w) => w.action !== own?.action || w.file !== own.file)
    for (const link of others.filter(synced)) await refreshWorkflow(link, graph, hash).catch(report)
  }

  const isLinked = (path: string) => {
    const { actions, workflows } = store.get()
    return actions.some((def) => def.source?.path === path) || workflows.some((w) => w.path === path)
  }

  function move(from: string, to: string) {
    const { actions, workflows, sources: { [from]: hash, ...sources } } = store.get()
    store.set({
      actions: actions.map((def) => (def.source?.path === from ? { ...def, source: { ...def.source, path: to } } : def)),
      workflows: workflows.map((w) => (w.path === from ? { ...w, path: to } : w)),
      sources: hash ? { ...sources, [to]: hash } : sources,
    })
    enqueue(() => server.move(from, to))
  }

  function onSave(editor: WorkflowStore, workflow: EditorWorkflow): () => void {
    if (workflow.path !== editor.activeWorkflow?.path || !isLinked(workflow.path)) return () => {}
    const graph = capture()
    return () => enqueue(async () => server.push(workflow.path, await graph))
  }

  function onRename(workflow: EditorWorkflow): (renamed: unknown) => void {
    const from = workflow.path
    return (renamed) => {
      if (renamed !== false && from !== workflow.path && isLinked(from)) move(from, workflow.path)
    }
  }

  function watch(editor: WorkflowStore) {
    const follow = () => {
      const active = editor.activeWorkflow
      const now = store.get().workflow
      if (!active?.isPersisted) store.set({ workflow: null })
      else if (active.path !== now?.path) store.set({ workflow: { path: active.path, name: active.filename } })
    }
    editor.$onAction(({ name, args, after }) => {
      if (name === 'saveWorkflow') after(onSave(editor, args[0] as EditorWorkflow))
      if (name === 'renameWorkflow') after(onRename(args[0] as EditorWorkflow))
      after(follow)
    })
    follow()
    api.addEventListener('comfyart.sources', () => void load().catch(report))
  }

  return { store, server, capture, placeable, retitle, load, watch }
}
