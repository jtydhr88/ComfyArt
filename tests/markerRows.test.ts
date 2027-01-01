import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'

import { createServer, type ViteDevServer } from 'vite'

import type { ObjectInfo, PromptGraph } from '../src/actionkit/types.ts'
import type { LiveGraph, LiveNode } from '../src/editor/host.ts'

const GRAPH: PromptGraph = {
  1: { class_type: 'CLIPTextEncode', inputs: { text: 'a cat', clip: ['4', 1] }, _meta: { title: 'Positive' } },
  2: { class_type: 'CLIPTextEncode', inputs: { text: ['9', 0], clip: ['4', 1] }, _meta: { title: 'Linked text' } },
  3: { class_type: 'EmptyLatentImage', inputs: { width: 512, height: 512, batch_size: 1 }, _meta: { title: 'Empty Latent Image' } },
  5: { class_type: 'LoadImage', inputs: { image: 'a.png' }, _meta: { title: 'Load Image' } },
  6: { class_type: 'PrimitiveInt', inputs: { value: 8 }, _meta: { title: 'Int' } },
  7: { class_type: 'SaveImage', inputs: { images: ['5', 0], from: ['1', 0], and: ['2', 0], size: ['3', 0], n: ['6', 0] }, _meta: { title: 'Save Image' } },
}
const ALL = new Set(Object.keys(GRAPH))
const TEXT = ['STRING', { multiline: true }]
const INFO: ObjectInfo = {
  CLIPTextEncode: { input: { required: { text: TEXT, clip: ['CLIP'] } }, output: ['CONDITIONING'] },
  SaveImage: { input: { required: { images: ['IMAGE'], filename_prefix: ['STRING', { default: 'ComfyUI' }] } }, output: [], output_node: true },
  PreviewImage: { input: { required: { images: ['IMAGE'] } }, output: [], output_node: true },
  VAELoader: { input: { required: { vae_name: [['a.safetensors']] } }, output: ['VAE'] },
  UNETLoader: { input: { required: { unet_name: [['a.safetensors']] } }, output: ['MODEL'] },
  CheckpointLoaderSimple: { input: { required: { ckpt_name: [['a.safetensors']] } }, output: ['MODEL', 'CLIP', 'VAE'] },
}
const LOADERS: PromptGraph = {
  ...GRAPH,
  7: { ...GRAPH[7], inputs: { ...GRAPH[7].inputs, filename_prefix: 'ComfyUI' } },
  8: { class_type: 'VAELoader', inputs: { vae_name: 'a.safetensors' } },
  9: { class_type: 'UNETLoader', inputs: { unet_name: 'a.safetensors' } },
  10: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'a.safetensors' } },
}
const IDS = new Set(Object.keys(LOADERS))

const titled = (titles: Record<string, string>, graph = GRAPH): PromptGraph =>
  Object.fromEntries(Object.entries(graph).map(([id, node]) => [id, id in titles ? { ...node, _meta: { title: titles[id] } } : node]))

let server: ViteDevServer
let rowsOf: any
let titleEdits: any
let nodeLabel: any
let isOpen: any
let titles: any
let rules: any

before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'error' })
  const rows = await server.ssrLoadModule('/src/editor/markerRows.ts')
  rowsOf = (graph: PromptGraph, action: string, picks = {}, placeable = ALL) => rows.markerRows(graph, action, picks, placeable, INFO)
  ;({ titleEdits, isOpen, nodeLabel } = rows)
  titles = await server.ssrLoadModule('/src/editor/titles.ts')
  rules = await server.ssrLoadModule('/src/customMarkers.ts')
})
after(() => server.close())

const find = (rows: any[], marker: string) => rows.find((row) => row.marker === marker)

test('each marker offers the nodes the check accepts, required ones first', () => {
  const rows = rowsOf(GRAPH, 'generate')
  assert.deepEqual(rows.map((row: any) => row.marker), ['prompt', 'size', 'count', 'image', 'image2', 'base', 'strength'])
  assert.deepEqual(rows.filter((row: any) => row.required).map((row: any) => row.marker), ['prompt', 'size'])
  assert.deepEqual(find(rows, 'prompt').options, ['1'])
  assert.deepEqual(find(rows, 'size').options, ['3'])
  assert.deepEqual(find(rows, 'count').options, ['3', '6'])
  assert.deepEqual(find(rows, 'image').options, ['5'])
  assert.deepEqual(find(rows, 'strength').options, ['6'])
})

test('every offered node passes the check', () => {
  for (const { id } of rules.CUSTOM_ACTIONS) {
    for (const row of rowsOf(GRAPH, id)) {
      for (const option of row.options) {
        const name = option === '7' ? 'Out' : 'Node'
        const errors = rules.checkWorkflow(titled({ [option]: `${name} @${row.marker}` }), id).errors.filter((e: string) => e !== 'customWorkflows.missingMarkers' && !e.startsWith('customWorkflows.output'))
        assert.deepEqual(errors, [], `${id} @${row.marker} on ${option}`)
      }
    }
  }
})

test('marked nodes are preselected whatever the case, and keep their titles', () => {
  const graph = titled({ 1: 'Positive @Prompt', 3: '@SIZE @count' })
  const rows = rowsOf(graph, 'generate')
  assert.equal(find(rows, 'prompt').value, '1')
  assert.equal(find(rows, 'size').value, '3')
  assert.equal(find(rows, 'count').value, '3')
  assert.ok(!rows.some(isOpen))
  assert.deepEqual(titleEdits(graph, rows), {})
})

test('a chosen node gets the marker after its own title', () => {
  assert.deepEqual(titleEdits(GRAPH, rowsOf(GRAPH, 'generate', { prompt: '1', size: '3', count: '3' })), { 1: 'Positive @prompt', 3: 'Empty Latent Image @size @count' })
})

test('a marker moves to the chosen node and the other words stay', () => {
  const graph = titled({ 5: 'My @IMAGE, photo @image2', 8: 'Other' }, { ...GRAPH, 8: GRAPH[5] })
  const rows = rowsOf(graph, 'style', { image: '8', prompt: '', save: '' }, new Set([...ALL, '8']))
  assert.deepEqual(titleEdits(graph, rows), { 5: 'My, photo @image2', 8: 'Other @image' })
})

test('an optional marker set to not used is taken off', () => {
  const graph = titled({ 1: '@prompt', 3: '@size', 6: '@count' })
  assert.deepEqual(titleEdits(graph, rowsOf(graph, 'generate', { count: '' })), { 6: '' })
})

test('@width and @height cover @size', () => {
  const sides = { 6: { ...GRAPH[6], _meta: { title: '@width' } }, 8: { ...GRAPH[6], _meta: { title: '@height' } } }
  const graph = { ...titled({ 1: '@prompt' }), ...sides, 7: { ...GRAPH[7], inputs: { ...GRAPH[7].inputs, h: ['8', 0] } } } as PromptGraph
  const rows = rowsOf(graph, 'generate', {}, new Set([...ALL, '8']))
  assert.deepEqual(rules.checkWorkflow(graph, 'generate').errors, [])
  assert.equal(find(rows, 'size').covered, '@width + @height')
  assert.ok(!rows.some(isOpen))
  assert.deepEqual(titleEdits(graph, rows), {})
})

test('a workflow without a size node offers @width and @height', () => {
  const { 3: _, ...graph } = GRAPH
  const rows = rowsOf(graph, 'generate', { width: '6' })
  assert.deepEqual(rows.filter((row: any) => row.required).map((row: any) => row.marker), ['prompt', 'size', 'width', 'height'])
  assert.ok(isOpen(find(rows, 'height')))
  assert.ok(!rowsOf(graph, 'generate', { width: '6', height: '6', prompt: '1' }).some(isOpen))
})

test('@save is required when the workflow has several ends', () => {
  const graph = { ...GRAPH, 8: { class_type: 'PreviewImage', inputs: { images: ['5', 0] } } } as PromptGraph
  const save = find(rowsOf(graph, 'upscale', {}, new Set([...ALL, '8'])), 'save')
  assert.ok(save.required)
  assert.deepEqual(save.options, ['7', '8'])
  assert.deepEqual(rules.missingMarkers(titled({ 5: '@image' }, graph), 'upscale'), ['save'])
})

test('@prompt offers the multiline text nodes, or any text node when there are none', () => {
  assert.deepEqual(find(rowsOf(LOADERS, 'generate', {}, IDS), 'prompt').options, ['1'])
  const { 1: _, ...rest } = LOADERS
  assert.deepEqual(find(rowsOf(rest, 'generate', {}, IDS), 'prompt').options, ['5', '7', '8', '9', '10'])
})

test('@unet offers the nodes whose first output is the model', () => {
  assert.deepEqual(find(rowsOf(LOADERS, 'generate', {}, IDS), 'unet').options, ['9', '10'])
})

test('@save offers output nodes only, and shows when required or carried', () => {
  assert.deepEqual(find(rowsOf(LOADERS, 'generate', {}, IDS), 'save').options, ['7'])
  assert.deepEqual(rowsOf(GRAPH, 'generate').some((row: any) => row.marker === 'save'), false)
  const carried = titled({ 7: '@save' })
  assert.deepEqual(find(rowsOf(carried, 'generate'), 'save').value, '7')
  assert.deepEqual(find(rowsOf(carried, 'generate', { save: '' }), 'save').value, '')
})

test('a node that carries the marker stays offered and chosen outside the narrowed list', () => {
  const rows = rowsOf(titled({ 7: '@prompt', 8: '@unet' }, LOADERS), 'generate', {}, IDS)
  assert.deepEqual(find(rows, 'prompt').options, ['1', '7'])
  assert.deepEqual(find(rows, 'prompt').value, '7')
  assert.deepEqual(find(rows, 'unet').value, '8')
})

test('a required marker with one node is chosen until the user clears it, an optional one is not', () => {
  const rows = rowsOf(GRAPH, 'generate')
  assert.deepEqual([find(rows, 'prompt').value, find(rows, 'size').value, find(rows, 'count').value], ['1', '3', ''])
  assert.deepEqual(find(rowsOf(GRAPH, 'generate', { size: '' }), 'size').value, '')
  assert.deepEqual(find(rowsOf(titled({ 2: '@prompt' }), 'generate'), 'prompt').value, '1')
  assert.deepEqual(find(rowsOf({ ...GRAPH, 8: GRAPH[1] }, 'generate', {}, IDS), 'prompt').value, '')
})

test('an optional marker without a node is hidden, a required one stays', () => {
  const { 5: _, 6: __, ...graph } = GRAPH
  assert.deepEqual(rowsOf(graph, 'generate').map((row: any) => row.marker), ['prompt', 'size', 'count'])
  assert.deepEqual(find(rowsOf(graph, 'upscale'), 'image').options, [])
})

test('text nodes show the start of their text', () => {
  const graph: PromptGraph = {
    1: { ...GRAPH[1], inputs: { text: ' a cat\n on a sofa by the window at night' } },
    2: { ...GRAPH[1], inputs: { text: '' } },
    3: GRAPH[3],
  }
  assert.deepEqual(nodeLabel(graph, 'prompt', '1'), 'Positive #1: a cat on a sofa by the w…')
  assert.deepEqual(nodeLabel(GRAPH, 'prompt', '1'), 'Positive #1: a cat')
  assert.deepEqual(nodeLabel(graph, 'prompt', '2'), 'Positive #2')
  assert.deepEqual(nodeLabel(graph, 'size', '3'), 'Empty Latent Image #3')
})

test('titles reach nodes inside subgraphs, and a node shared by two of them is left out', () => {
  const node = (title: string, subgraph?: LiveGraph): LiveNode => Object.assign(Object.create({ constructor: { title: 'Load Image' } }), { title, type: 'LoadImage', subgraph })
  const graphOf = (nodes: Record<string, LiveNode>): LiveGraph => ({ getNodeById: (id) => nodes[id] ?? null })
  const own = node('Own')
  const plain = node('@image')
  const twice = graphOf({ 1: node('Shared') })
  const root = graphOf({ 1: plain, 2: node('Sub', graphOf({ 4: node('Deep', graphOf({ 5: own })) })), 3: node('A', twice), 6: node('B', twice) })
  assert.deepEqual([...titles.placeableIds(root, ['1', '2:4:5', '3:1', '6:1', '9', '1:7'])], ['1', '2:4:5'])
  titles.setTitles(root, { '2:4:5': 'Own @image', 1: '' })
  assert.equal(own.title, 'Own @image')
  assert.equal(plain.title, 'Load Image')
})
