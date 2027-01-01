import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'

import { createServer, type ViteDevServer } from 'vite'

const PATH = 'workflows/cards/Solid.json'
const SOURCE = { path: PATH, hash: 'old' }
const GRAPH = {
  1: { class_type: 'EmptyImage', inputs: { width: 64, height: 64, batch_size: 1, color: 0 } },
  2: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'solid' } },
}
const CUTOUT = {
  1: { class_type: 'LoadImage', inputs: { image: 'a.png' }, _meta: { title: '@image' } },
  2: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'cut' } },
}
const ACTION = {
  version: 1, id: 'solid', name: 'Solid', workflow: GRAPH, nodes: { 1: { class_type: 'EmptyImage', title: '' }, 2: { class_type: 'SaveImage', title: '' } },
  io: { inputs: [{ node: '1', input: 'width', kind: 'param', label: 'Width', key: 'kept_key', ptype: 'INT', default: 64 }], outputs: [{ node: '2', kind: 'image', label: 'Result' }] },
}
const INFO = {
  EmptyImage: { input: { required: { width: ['INT', {}], height: ['INT', {}], batch_size: ['INT', {}], color: ['INT', {}] } }, output: ['IMAGE'], output_name: ['IMAGE'], display_name: 'EmptyImage' },
  SaveImage: { input: { required: { images: ['IMAGE'], filename_prefix: ['STRING', {}] } }, output: [], output_name: [], output_node: true, display_name: 'Save Image' },
}

const page = globalThis as any
let server: ViteDevServer
let puts: [string, any][]
let sourceGraph: unknown
const load = (path: string) => server.ssrLoadModule(path)

before(async () => {
  page.BroadcastChannel = class extends EventTarget { postMessage() {} close() {} }
  page.localStorage = { getItem: () => null, setItem() {} }
  page.location = new URL('http://comfy/comfyart/')
  page.WebSocket = class {}
  page.fetch = async (url: string, init?: RequestInit) => {
    const path = decodeURIComponent(url).replace(/^\/api/, '')
    if (init?.method === 'PUT') {
      puts.push([path, JSON.parse(String(init.body))])
      return Response.json({})
    }
    if (path === '/object_info') return Response.json(INFO)
    if (path === '/userdata?dir=comfyart/actions') return Response.json(['solid.json'])
    if (path === '/comfyart/userdata/comfyart/actions/solid.json') return Response.json({ ...ACTION, source: SOURCE })
    if (path === '/comfyart/userdata/comfyart/workflows/cutout/mine.json') return Response.json(CUTOUT)
    if (path.startsWith('/comfyart/sources/graph')) return Response.json(sourceGraph)
    if (path === '/comfyart/sources') return Response.json({ sources: [{ path: PATH, hash: 'new' }], workflows: [] })
    return path.startsWith('/userdata') ? Response.json([]) : new Response(null, { status: 204 })
  }
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'error' })
})
after(() => server.close())
beforeEach(() => { puts = [] })

test('a source is named after the workflow without its folder root and extension', async () => {
  const { sourceName } = await load('/src/sourceLinks.ts')
  assert.deepEqual([PATH, 'workflows/Form.app.json'].map(sourceName), ['cards/Solid', 'Form'])
})

test('an action file keeps its source and its input keys', async () => {
  const { loadActions, actionsAtom } = await load('/src/customActions.ts')
  await loadActions()
  const [def] = actionsAtom.get()
  assert.deepEqual(def.source, SOURCE)
  assert.equal(def.io.inputs[0].key, 'kept_key')
})

test('the agent keeps the link when it renames an action and drops it with a new workflow', async () => {
  const { loadActions } = await load('/src/customActions.ts')
  const { customActionCommand } = await load('/src/actionAgent.ts')
  await loadActions()
  await customActionCommand({ op: 'save', action: 'solid', name: 'Card' })
  await customActionCommand({ op: 'save', action: 'solid', workflow: GRAPH })
  assert.deepEqual(puts.map(([path, def]) => [path, def.name, def.source]), [['/comfyart/custom-actions/solid', 'Card', SOURCE], ['/comfyart/custom-actions/solid', 'Card', undefined]])
})

test('a custom workflow is relinked to the stored graph, and kept when a marker is gone', async () => {
  const { relinkCustomWorkflow, unlinkCustomWorkflow } = await load('/src/customWorkflows.ts')
  const source = { path: PATH, hash: 'new' }
  sourceGraph = CUTOUT
  await relinkCustomWorkflow('cutout', 'mine.json', source)
  assert.deepEqual(puts, [[`/comfyart/custom-workflows/cutout/mine.json?path=${PATH}&hash=new`, CUTOUT]])
  sourceGraph = { ...CUTOUT, 1: { ...CUTOUT[1], _meta: { title: 'Photo' } } }
  await assert.rejects(relinkCustomWorkflow('cutout', 'mine.json', source), /mine: /)
  await unlinkCustomWorkflow('cutout', 'mine.json')
  assert.deepEqual(puts.map(([path]) => path).slice(1), ['/comfyart/custom-workflows/cutout/mine.json'])
})
