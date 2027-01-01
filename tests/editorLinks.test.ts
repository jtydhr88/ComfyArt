import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'

import { createServer, type ViteDevServer } from 'vite'

import type { ActionDef, PromptGraph } from '../src/actionkit/types.ts'
import type { ComfyApi, ComfyApp, EditorWorkflow, LiveNode, WorkflowStore } from '../src/editor/host.ts'
import type { WorkflowLink } from '../src/sourceLinks.ts'

const PATH = 'workflows/Solid.json'
const CUTOUT: PromptGraph = {
  1: { class_type: 'LoadImage', inputs: { image: undefined }, _meta: { title: '@image' } },
  2: { class_type: 'SaveImage', inputs: { images: ['1', 0] } },
}
const PAIR: PromptGraph = {
  1: { class_type: 'LoadImage', inputs: { image: 'a.png' }, _meta: { title: 'Photo @image' } },
  2: { class_type: 'LoadImage', inputs: { image: 'b.png' }, _meta: { title: 'Photo' } },
  3: { class_type: 'ImageBlend', inputs: { image1: ['1', 0], image2: ['2', 0] }, _meta: { title: 'Blend' } },
  4: { class_type: 'SaveImage', inputs: { images: ['3', 0] }, _meta: { title: 'Save' } },
}
const ACTION = { version: 1, id: 'solid', name: 'Solid', io: { inputs: [], outputs: [] }, workflow: CUTOUT, nodes: {}, source: { path: PATH, hash: 'old' } }

type Watch = Parameters<WorkflowStore['$onAction']>[0]

let server: ViteDevServer
let calls: [string, string, unknown][]
let workflows: WorkflowLink[]
let actions: unknown[]
let graph: PromptGraph
let hashOf: (body: string) => string
let active: EditorWorkflow
let watchers: Watch[]
let events: (() => void)[]
let links: any
let staleCount: (state: unknown) => number

const editor = { get activeWorkflow() { return active }, $onAction: (watch: Watch) => { watchers.push(watch) } }

const api: ComfyApi = {
  async fetchApi(route, init) {
    const path = decodeURIComponent(route.split('?')[0])
    if (init?.method !== 'GET') calls.push([init!.method!, decodeURIComponent(route), JSON.parse(init!.body as string)])
    if (path === '/comfyart/sources') return Response.json(init?.method === 'PUT' ? { hash: hashOf(init.body as string) } : { sources: [{ path: PATH, hash: 'new' }], workflows })
    if (path === '/comfyart/custom-actions') return Response.json({ actions })
    if (path === '/comfyart/userdata/comfyart/workflow-config.json') return Response.json({ upscale: 'Big.json' })
    if (path === '/comfyart/userdata/comfyart/workflows/cutout/Solid.json') return Response.json(CUTOUT)
    if (path.startsWith('/comfyart/userdata/')) return new Response(null, { status: 204 })
    return Response.json({})
  },
  addEventListener: (_, handler) => { events.push(handler) },
}

const live = (id: string) => ({
  type: graph[id].class_type,
  get title() { return graph[id]._meta?.title ?? '' },
  set title(title: string) { graph = { ...graph, [id]: { ...graph[id], _meta: { title } } } },
}) as unknown as LiveNode

const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

async function perform(name: string, workflow: EditorWorkflow, work: () => unknown = () => undefined) {
  const done: ((result: unknown) => void)[] = []
  for (const watch of watchers) watch({ name, args: [workflow], after: (fn) => { done.push(fn) } })
  const result = work()
  for (const fn of done) fn(result)
  await settled()
}

before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'error' })
})
after(() => server.close())

beforeEach(async () => {
  calls = []
  workflows = []
  actions = [ACTION]
  graph = CUTOUT
  hashOf = () => 'new'
  watchers = []
  events = []
  active = { path: PATH, filename: 'Solid', isPersisted: true }
  const module = await server.ssrLoadModule('/src/editor/links.ts')
  staleCount = module.staleCount
  const app = {
    graphToPrompt: async () => ({ output: graph }),
    rootGraph: { getNodeById: live },
    extensionManager: { command: { execute: async () => {} } },
  } as unknown as ComfyApp
  links = module.createLinks(app, api)
  links.watch(editor)
  await links.load()
})

test('saving a linked workflow sends its graph', async () => {
  await perform('saveWorkflow', active)
  assert.deepEqual(calls, [['PUT', `/comfyart/sources?path=${PATH}`, { ...CUTOUT, 1: { ...CUTOUT[1], inputs: { image: null } } }]])
})

test('saving a workflow that is not linked or not the open one sends nothing', async () => {
  await perform('saveWorkflow', { path: 'workflows/Other.json', filename: 'Other', isPersisted: true })
  active = { path: 'workflows/Other.json', filename: 'Other', isPersisted: true }
  await perform('saveWorkflow', active)
  assert.deepEqual(calls, [])
})

test('a rename moves the link and the save that follows goes to the new path', async () => {
  await Promise.all([
    perform('renameWorkflow', active, () => { active.path = 'workflows/New.json' }),
    perform('saveWorkflow', active),
  ])
  assert.deepEqual(calls.map(([method, route]) => [method, route]), [['POST', '/comfyart/sources/move'], ['PUT', '/comfyart/sources?path=workflows/New.json']])
  assert.deepEqual(calls[0][2], { from: PATH, to: 'workflows/New.json' })
})

test('a refused rename leaves the link where it is', async () => {
  await perform('renameWorkflow', active, () => false)
  assert.deepEqual(calls, [])
})

test('the open workflow is followed and its stale items are counted', async () => {
  assert.deepEqual(links.store.get().workflow, { path: PATH, name: 'Solid' })
  assert.equal(staleCount(links.store.get()), 1)
  workflows = [{ action: 'cutout', file: 'a.json', path: PATH, hash: 'old' }, { action: 'cutout', file: 'b.json', path: PATH, hash: 'new' }]
  for (const event of events) event()
  await settled()
  await settled()
  assert.equal(staleCount(links.store.get()), 2)
  active = { path: 'workflows/Unsaved.json', filename: 'Unsaved', isPersisted: false }
  await perform('openWorkflow', active)
  assert.equal(links.store.get().workflow, null)
  assert.equal(staleCount(links.store.get()), 0)
})

test('a workflow linked to a feature is picked for it, and one that is a model is only stored', async () => {
  const source = { path: PATH, hash: 'new' }
  await links.server.addWorkflow('cutout', 'Solid.json', CUTOUT, source)
  await links.server.addWorkflow('generate', 'Solid.json', CUTOUT, source)
  assert.deepEqual(calls.map(([method, route]) => [method, route]), [
    ['POST', '/userdata/comfyart/workflow-config.json?overwrite=true&full_info=false'],
    ['PUT', `/comfyart/custom-workflows/cutout/Solid.json?path=${PATH}&hash=new`],
    ['PUT', `/comfyart/custom-workflows/generate/Solid.json?path=${PATH}&hash=new`],
  ])
  assert.deepEqual(calls[0][2], { upscale: 'Big.json', cutout: 'Solid.json' })
})

test('unlinking a feature stores the same workflow without its source', async () => {
  assert.equal(await links.server.readWorkflow('generate', 'Solid.json'), null)
  await links.server.unlinkWorkflow('cutout', 'Solid.json')
  assert.deepEqual(calls.map(([method, route]) => [method, route]), [['PUT', '/comfyart/custom-workflows/cutout/Solid.json']])
})

async function linkPair() {
  const { createAction } = await server.ssrLoadModule('/src/actionkit/rebind.ts')
  const { normalizeIo } = await server.ssrLoadModule('/src/actionkit/io.ts')
  const io = normalizeIo({ inputs: [{ node: '1', input: 'image', kind: 'image', label: 'Picture' }], outputs: [{ node: '4', kind: 'image', label: 'Image' }] })
  const linked = (id: string, hash: string): ActionDef => createAction({ id, name: id, workflow: PAIR, io, source: { path: PATH, hash } })
  graph = PAIR
  hashOf = (body) => (body === JSON.stringify(PAIR) ? 'before' : 'after')
  actions = [linked('fresh', 'before'), linked('stale', 'old')]
  workflows = [
    { action: 'cutout', file: 'own.json', path: PATH, hash: 'before' },
    { action: 'cutout', file: 'fresh.json', path: PATH, hash: 'before' },
    { action: 'cutout', file: 'stale.json', path: PATH, hash: 'old' },
    { action: 'generate', file: 'lost.json', path: PATH, hash: 'before' },
    { action: 'cutout', file: 'other.json', path: 'workflows/Other.json', hash: 'before' },
  ]
  await links.load()
}

test('a title change of the form brings the links that were up to date along, and only those', async () => {
  await linkPair()
  await links.retitle(PATH, { 1: 'Photo', 2: 'Photo @image' }, {}, workflows[0])
  const saved = calls.filter(([, route]) => !route.startsWith('/comfyart/sources'))
  assert.deepEqual(saved.map(([, route]) => route), ['/comfyart/custom-actions/fresh', `/comfyart/custom-workflows/cutout/fresh.json?path=${PATH}&hash=after`])
  const def = saved[0][2] as ActionDef
  assert.deepEqual(def.source, { path: PATH, hash: 'after' })
  assert.deepEqual(def.workflow, graph)
  assert.equal(def.io.inputs[0].node, '1')
  assert.equal(def.nodes[1].title, 'Photo')
  assert.deepEqual(saved[1][2], graph)
})

test('a title change brings nothing along when no title changes or the graph had other changes', async () => {
  await linkPair()
  await links.retitle(PATH, {}, {})
  assert.deepEqual(calls, [])
  graph = { ...PAIR, 1: { ...PAIR[1], inputs: { image: 'c.png' } } }
  await links.retitle(PATH, { 1: 'Photo', 2: 'Photo @image' }, {})
  assert.deepEqual(calls.map(([, route]) => route), [`/comfyart/sources?path=${PATH}`, `/comfyart/sources?path=${PATH}`])
})
