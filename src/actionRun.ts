import { createShapeId, type Editor, type JsonValue, type TLShape, type TLShapeId } from 'tldraw'

import { actionFilm } from './actionkit/actionFilm'
import { buildPrompt } from './actionkit/build'
import type { Film } from './actionkit/film'
import { promptInput } from './actionkit/io'
import type { ActionDef, ActionOutput, ActionValues } from './actionkit/types'
import { ACTION_MODEL, objectInfo } from './customActions'
import type { ResultFile } from './actionkit/results'
import { pickResults } from './actionResults'
import { promptHistory, type ImageRef } from './comfy'
import { shownFilm } from './film'
import { freeSpot, keepRef, placeMedia, registerPlacer, resultSpots, selectResults, spawnHolder, startJob, toMedia, type ErrorSink, type GenInfo, type Media, type MediaKind } from './jobs'
import { AUDIO, AUDIO_SIZE, MODEL } from './shapes/EmbedShapes'
import { GENERATOR, type GeneratorShape } from './shapes/GeneratorShape'
import { TEXT, type TextShape } from './shapes/TextShape'
import { annotated, type Built } from './workflows'
import { t } from './i18n'

export type Sources = Record<string, string>
export interface ActionState { values: ActionValues; sources: Sources }
interface ActionExtra extends ActionState { action: string; tool: string; outputs: ActionOutput[]; prompt?: string; film?: Film }
type Item = { text: string } | { media: Media }

const MODEL_SIZE = 480
const TEXT_H = 160
const TEXT_SIZE = 20
const SQUARE = 512

const fileRef = (src: string) => (/^(\/|https?:)/.test(src) ? annotated(src) : src)

const waitOutput = (def: ActionDef) => def.io.outputs.find((o) => o.kind !== 'text') ?? def.io.outputs[0]

function jobKind(o: ActionOutput | undefined): MediaKind {
  return o?.kind === 'video' || o?.kind === 'audio' || o?.kind === 'model' ? o.kind : 'image'
}

export const actionStateOf = (shape: TLShape): ActionState => {
  const state = shape.meta.action as Partial<ActionState> | undefined
  return { values: state?.values ?? {}, sources: state?.sources ?? {} }
}

async function buildAction(def: ActionDef, values: ActionValues, sources: Sources): Promise<Built> {
  const filled: ActionValues = { ...values }
  for (const [key, src] of Object.entries(sources)) if (src) filled[key] = fileRef(src)
  const { graph, missing } = buildPrompt(def, filled, { objectInfo: await objectInfo() })
  if (missing.length) throw new Error(t('customActions.missing', missing.join(', ')))
  for (const it of def.io.inputs) {
    if (it.role === 'mask' && filled[it.key] && graph[it.node]?.class_type === 'LoadImageMask') graph[it.node].inputs.channel = 'alpha'
  }
  const wait = waitOutput(def)
  if (!wait || !graph[wait.node]) throw new Error(t('customActions.noOutput'))
  return { graph, result: wait.node }
}

export function promptOf(def: ActionDef, values: ActionValues): string {
  const it = promptInput(def.io)
  return it ? String(values[it.key] ?? it.default ?? '').trim() : ''
}

export function startAction(editor: Editor, holder: TLShapeId, def: ActionDef, state: ActionState, onError: ErrorSink, opts: { name?: string; runOn?: string } = {}) {
  const wait = waitOutput(def)
  const prompt = promptOf(def, state.values)
  const extra: ActionExtra = { action: def.id, tool: def.name, outputs: def.io.outputs, values: state.values, sources: state.sources, ...(prompt ? { prompt } : {}) }
  const build = buildAction(def, state.values, state.sources).then((built) => {
    const film = actionFilm(def, built.graph)
    if (film) extra.film = film
    return built
  })
  return startJob(editor, holder, build, {
    name: opts.name ?? [def.name, prompt.slice(0, 24)].filter(Boolean).join(' · '),
    kind: jobKind(wait),
    placer: 'action',
    runOn: opts.runOn,
    expect: wait?.kind,
    extra: extra as unknown as Record<string, unknown>,
  }, onError)
}

function holderSize(def: ActionDef, beside: TLShape | undefined): [number, number] | undefined {
  const kind = waitOutput(def)?.kind
  if (kind === 'audio') return AUDIO_SIZE
  if (kind === 'model') return [MODEL_SIZE, MODEL_SIZE]
  const media = beside?.type === 'image' || beside?.type === 'video' ? beside : null
  if (kind === 'text') return [media ? (media.props as { w: number }).w : SQUARE, TEXT_H]
  return media ? undefined : [SQUARE, SQUARE]
}

export function runAction(editor: Editor, def: ActionDef, state: ActionState, onError: ErrorSink, opts: { beside?: TLShape; quiet?: boolean; name?: string } = {}): TLShapeId {
  const size = holderSize(def, opts.beside)
  let holder: TLShapeId
  if (opts.beside) holder = spawnHolder(editor, opts.beside, size)
  else {
    const [w, h] = size ?? [SQUARE, SQUARE]
    const [x, y] = freeSpot(editor, w, h)
    holder = createShapeId()
    editor.createShape({ id: holder, type: GENERATOR, x, y, props: { w, h } })
    if (!opts.quiet) editor.zoomToBounds({ x, y, w, h }, { inset: 200, animation: { duration: 200 } })
  }
  const shape = editor.getShape(holder)!
  editor.updateShape({ id: holder, type: GENERATOR, meta: { ...shape.meta, temp: true, quiet: !!opts.quiet } })
  void startAction(editor, holder, def, state, onError, { name: opts.name })
  return holder
}

export function runGenerator(editor: Editor, shape: GeneratorShape, def: ActionDef, runOn: string, onError: ErrorSink) {
  const state = actionStateOf(shape)
  const it = promptInput(def.io)
  const values = it ? { ...state.values, [it.key]: shape.props.prompt } : state.values
  return startAction(editor, shape.id, def, { values, sources: state.sources }, onError, { runOn })
}

function kept(file: ResultFile): Promise<ImageRef> {
  const size = file.width && file.height ? { metadata: { width: file.width, height: file.height } } : {}
  const ref: ImageRef = { filename: file.filename, subfolder: file.subfolder, type: file.type, ...size }
  return keepRef(ref).catch(() => ref)
}

async function itemsOf(outputs: ActionOutput[], hist: Record<string, unknown>): Promise<Item[]> {
  const groups = await Promise.all(outputs.map((o) => Promise.all(pickResults(hist[o.node], o.kind).map(async (it): Promise<Item> => (
    'text' in it ? it : { media: await toMedia(await kept(it.file), it.kind) }
  )))))
  return groups.flat()
}

function sizeOf(item: Item, w: number): [number, number] {
  if ('text' in item) return [w, TEXT_H]
  const m = item.media
  if (m.kind === 'audio') return AUDIO_SIZE
  if (m.kind === 'model') return [MODEL_SIZE, MODEL_SIZE]
  return [w, (w * m.h) / Math.max(1, m.w)]
}

function create(editor: Editor, item: Item, x: number, y: number, w: number, name: string, parentId: TLShape['parentId']): TLShapeId {
  const id = createShapeId()
  if ('text' in item) {
    editor.createShape<TextShape>({ id, type: TEXT, x, y, parentId, props: { text: item.text, size: TEXT_SIZE, autoSize: false, w } })
    return id
  }
  const m = item.media
  if (m.kind === 'audio') editor.createShape({ id, type: AUDIO, x, y, parentId, props: { src: m.src, name } })
  else if (m.kind === 'model') editor.createShape({ id, type: MODEL, x, y, parentId, props: { w: MODEL_SIZE, h: MODEL_SIZE, src: m.src, name, ext: m.ref.filename.split('.').pop()?.toLowerCase() || 'glb' } })
  else return placeMedia(editor, m, name, x, y, w, parentId)
  return id
}

registerPlacer('action', async (editor, holder, _media, job) => {
  const extra = job.extra as unknown as ActionExtra
  const items = await itemsOf(extra.outputs, (await promptHistory(job.id))?.outputs ?? {})
  if (!items.length) throw new Error(t('jobs.noOutput'))
  const w = (holder.props as { w: number }).w
  const b = editor.getShapePageBounds(holder)!
  const gen: GenInfo = {
    tool: extra.tool,
    workflow: `${ACTION_MODEL}${extra.action}`,
    ...(extra.prompt ? { prompt: extra.prompt } : {}),
    inputs: { action: { values: extra.values, sources: extra.sources } as unknown as JsonValue },
  }
  const shot = extra.film && items.find((it) => 'media' in it && it.media.kind === 'video')
  const film = shot && 'media' in shot ? await shownFilm(extra.film!, shot.media.src) : null
  const ids: TLShapeId[] = []
  editor.run(() => {
    editor.deleteShape(holder.id)
    resultSpots(editor, holder, b, items.map((it) => sizeOf(it, w))).forEach((p, i) => {
      const id = create(editor, items[i], p.x, p.y, w, job.name, p.parentId)
      editor.updateShape({ id, type: editor.getShape(id)!.type, meta: { gen: gen as unknown as JsonValue, ...(film && items[i] === shot ? { film: film as unknown as JsonValue, filmAt: Date.now() } : {}) } })
      ids.push(id)
    })
  }, { history: 'ignore' })
  selectResults(editor, holder, ids)
  return { shapes: ids, srcs: items.flatMap((it) => ('media' in it ? [it.media.src] : [])) }
})
