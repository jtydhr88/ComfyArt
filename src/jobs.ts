import { AssetRecordType, atom, createShapeId, isShapeId, type Editor, type TLParentId, type JsonValue, type TLAsset, type TLAssetId, type TLImageAsset, type TLShape, type TLShapeId, type TLVideoAsset } from 'tldraw'

import type { OutputKind } from './actionkit/types'
import { hasResults } from './actionResults'
import { cancelPrompt, mediaMeta, promptHistory, queuePrompt, refKind, runSeconds, uploadImage, viewUrl, waitForImages, waitForOutput, type ImageRef } from './comfy'
import { GENERATOR, type GeneratorShape } from './shapes/GeneratorShape'
import { notify } from './notices'
import type { Built } from './workflows'
import { t } from './i18n'

export type MediaKind = 'image' | 'video' | 'audio' | 'model'

export interface Job {
  id: string
  node: string
  name: string
  kind: MediaKind
  placer?: string
  extra?: Record<string, unknown>
  partial?: string[]
  expect?: OutputKind
  stopping?: boolean
}

export interface Media { ref: ImageRef; src: string; w: number; h: number; kind: MediaKind }
export type ErrorSink = (msg: string) => void
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
export interface Placed { srcs: string[]; shapes: TLShapeId[] }
export type Placer = (editor: Editor, holder: TLShape, media: Media[], job: Job, onError: ErrorSink) => Promise<void | Placed>

export const GAP = 40
const active = new Set<string>()
const settled = new Set<string>()
const dropped = new Map<string, () => void>()
const placers: Record<string, Placer> = {}

export interface JobResult { srcs: string[]; shapes?: TLShapeId[]; error?: string }
export const resultsAtom = atom<Record<string, JobResult>>('job results', {})

function report(holderId: TLShapeId, result: JobResult) {
  resultsAtom.update((r) => ({ ...r, [holderId]: result }))
}

export function registerPlacer(name: string, placer: Placer) {
  placers[name] = placer
}

export type MediaAsset = (TLImageAsset | TLVideoAsset) & { props: { src: string } }

export function mediaAsset(editor: Editor, shape: TLShape | undefined): MediaAsset | null {
  const assetId = (shape?.props as { assetId?: TLAssetId | null } | undefined)?.assetId
  const asset = assetId ? editor.getAsset(assetId) : undefined
  return (asset?.type === 'image' || asset?.type === 'video') && asset.props.src ? asset as MediaAsset : null
}

export function fileSrc(editor: Editor, shape: TLShape | undefined): string | null {
  const src = mediaAsset(editor, shape)?.props.src ?? (shape?.props as { src?: unknown } | undefined)?.src
  return typeof src === 'string' && src ? src : null
}

export function jobOf(shape: TLShape): Job | null {
  return (shape.meta?.job as Job | undefined) ?? null
}

export async function keepRef(ref: ImageRef): Promise<ImageRef> {
  if (ref.type !== 'temp') return ref
  const res = await fetch(viewUrl(ref))
  if (!res.ok) throw new Error(`${ref.filename}: ${res.status}`)
  return { ...ref, ...(await uploadImage(await res.blob(), ref.filename)) }
}

export async function toMedia(ref: ImageRef, kind: MediaKind): Promise<Media> {
  const src = viewUrl(ref)
  if (kind === 'audio' || kind === 'model') return { ref, src, w: 0, h: 0, kind }
  const { w, h } = ref.metadata?.width && ref.metadata?.height
    ? { w: ref.metadata.width, h: ref.metadata.height }
    : await mediaMeta(src, kind)
  return { ref, src, w, h, kind }
}

export function assetOf(m: Media, name: string): TLAsset {
  return {
    id: AssetRecordType.createId(),
    typeName: 'asset',
    type: m.kind,
    props: { name, src: m.src, w: m.w, h: m.h, mimeType: m.kind === 'video' ? 'video/mp4' : m.ref.filename.endsWith('.svg') ? 'image/svg+xml' : m.ref.filename.endsWith('.webp') ? 'image/webp' : 'image/png', isAnimated: m.kind === 'video' || m.ref.filename.endsWith('.webp') },
    meta: {},
  } as TLAsset
}

export function placeMedia(editor: Editor, m: Media, name: string, x: number, y: number, w: number, parentId?: TLShape['parentId']): TLShapeId {
  const asset = assetOf(m, name)
  editor.createAssets([asset])
  const id = createShapeId()
  editor.createShape({ id, type: m.kind, x, y, ...(parentId ? { parentId } : {}), props: { assetId: asset.id, w, h: w * m.h / m.w } } as any)
  return id
}

export interface GenInfo {
  tool: string
  prompt?: string
  ratio?: string
  resolution?: string
  duration?: number
  workflow?: string
  refs?: string[]
  seed?: number
  seconds?: number
  settings?: Pick<GeneratorShape['props'], 'count' | 'quality' | 'style' | 'transparent' | 'cw' | 'ch'>
  inputs?: Record<string, JsonValue>
}

const GEN_INPUTS = ['refs', 'firstFrame', 'base', 'strength', 'colors', 'refModes', 'refStrengths', 'refControls', 'lastFrame', 'scenes', 'videoMode', 'motion', 'speech', 'negative', 'seed', 'loras', 'runOn']

function infoOf(holder: TLShape, job: Job): GenInfo {
  if (holder.type !== GENERATOR) return { tool: job.name }
  const p = (holder as GeneratorShape).props
  const { videoMode, scenes, firstFrame, lastFrame } = holder.meta as { videoMode?: string; scenes?: { prompt: string }[] | null; firstFrame?: string | null; lastFrame?: string | null }
  const story = videoMode === 'story' || (videoMode == null && Array.isArray(scenes))
  const prompt = (story && scenes?.map((s) => s.prompt).join(' / ')) || p.prompt
  if (!prompt) return { tool: job.name }
  const framed = (videoMode != null && videoMode !== 'refs') || firstFrame !== undefined
  const refs = framed ? [firstFrame, videoMode === 'frames' ? lastFrame : null].filter((x): x is string => !!x) : holder.meta.refs as string[] | undefined
  const inputs = Object.fromEntries(GEN_INPUTS.filter((k) => holder.meta[k] != null).map((k) => [k, holder.meta[k]!]))
  return {
    tool: t('common.generate'), prompt, ratio: p.ratio, resolution: p.resolution, duration: p.duration, workflow: p.workflow,
    ...(typeof job.extra?.seed === 'number' ? { seed: job.extra.seed } : {}),
    ...(refs?.length ? { refs } : {}),
    settings: { count: p.count, quality: p.quality, style: p.style, transparent: p.transparent, cw: p.cw, ch: p.ch },
    inputs,
  }
}

export function rowSpots(editor: Editor, holder: TLShape, sizes: [number, number][], from: [number, number]) {
  return sizes.map(([w, h]) => {
    const [x, y] = freeSpot(editor, w, h, from, holder.parentId)
    from = [x + w + GAP, y]
    return isShapeId(holder.parentId) ? editor.getPointInShapeSpace(holder.parentId, { x, y }) : { x, y }
  })
}

export const defaultPlacer: Placer = async (editor, holder, media, job) => {
  const w = (holder.props as { w: number }).w
  const seconds = await runSeconds(job.id).catch(() => undefined)
  const gen = { ...infoOf(holder, job), ...(seconds ? { seconds } : {}) }
  const b = editor.getShapePageBounds(holder)!
  const ids: TLShapeId[] = []
  editor.run(() => {
    editor.deleteShape(holder.id)
    const spots = [{ x: holder.x, y: holder.y }, ...rowSpots(editor, holder, media.slice(1).map((m) => [w, w * m.h / m.w]), [b.minX + w + GAP, b.minY])]
    media.forEach((m, i) => {
      const id = placeMedia(editor, m, job.name, spots[i].x, spots[i].y, w, holder.parentId)
      editor.updateShape({ id, type: editor.getShape(id)!.type, meta: { gen: gen as any }, ...(i ? {} : { index: holder.index }) })
      ids.push(id)
    })
  }, { history: 'ignore' })
  selectResults(editor, holder, ids)
}

export function selectResults(editor: Editor, holder: TLShape, ids: TLShapeId[]) {
  if (!holder.meta.quiet) editor.select(...ids)
}

async function keepPartial(editor: Editor, holder: TLShape, job: Job): Promise<number> {
  if (!job.partial) return 0
  const outputs = (await promptHistory(job.id))?.outputs ?? {}
  const refs: ImageRef[] = job.partial.flatMap((node) => outputs[node]?.images ?? [])
  const media = await Promise.all(refs.map(async (r) => toMedia(await keepRef(r).catch(() => r), 'video')))
  const w = (holder.props as { w: number }).w
  const b = editor.getShapePageBounds(holder)!
  editor.run(() => {
    rowSpots(editor, holder, media.map((m) => [w, w * m.h / m.w]), [b.maxX + GAP, b.minY]).forEach((p, i) => placeMedia(editor, media[i], job.name, p.x, p.y, w, holder.parentId))
  }, { history: 'ignore' })
  return media.length
}

async function finish(editor: Editor, holderId: TLShapeId, job: Job, onError: ErrorSink) {
  if (active.has(job.id)) return
  active.add(job.id)
  try {
    const refs = await Promise.race([
      job.expect ? waitForOutput(job.id, job.node, (out): ImageRef[] | null => (hasResults(out, job.expect!) ? [] : null)) : waitForImages(job.id, job.node),
      new Promise<never>((_, reject) => dropped.set(job.id, () => reject(new Error(t('jobs.interrupted'))))),
    ])
    settled.add(job.id)
    const media = await Promise.all(refs.map(async (r) => toMedia(await keepRef(r).catch(() => r), refKind(viewUrl(r)) === 'video' ? 'video' : job.kind)))
    const holder = editor.getShape(holderId)
    if (!holder) return
    const placed = await (placers[job.placer ?? ''] ?? defaultPlacer)(editor, holder, media, job, onError)
    report(holderId, placed ?? { srcs: media.map((m) => m.src) })
  } catch (e) {
    const holder = editor.getShape(holderId)
    const stopped = !!(holder && jobOf(holder)?.stopping)
    const kept = holder ? await keepPartial(editor, holder, job).catch(() => 0) : 0
    const msg = (stopped ? t('jobs.interrupted') : errorText(e)) + (kept ? ` ${t('jobs.partialKept', kept)}` : '')
    if (holder?.meta.temp) {
      editor.deleteShape(holderId)
      if (!stopped) void notify({ kind: 'task', title: t('jobs.failed', job.name), body: msg })
    } else if (holder) editor.updateShape({ id: holderId, type: holder.type, meta: { ...holder.meta, job: null, quiet: false } })
    report(holderId, { srcs: [], error: msg })
    if (holder && !stopped) onError(msg)
  } finally {
    active.delete(job.id)
    settled.delete(job.id)
    dropped.delete(job.id)
  }
}

export async function stopJob(editor: Editor, holderId: TLShapeId) {
  const holder = editor.getShape(holderId)
  const job = holder && jobOf(holder)
  if (!job || job.stopping) return
  const mark = (stopping: boolean) => editor.updateShape({ id: holderId, type: holder.type, meta: { ...holder.meta, job: { ...job, stopping } as any } })
  mark(true)
  try {
    if (await cancelPrompt(job.id)) dropped.get(job.id)?.()
  } catch (e) {
    if (editor.getShape(holderId)) mark(false)
    throw e
  }
}

export async function startJob(
  editor: Editor,
  holderId: TLShapeId,
  build: Promise<Built>,
  opts: { name: string; kind?: MediaKind; placer?: string; extra?: Record<string, unknown>; runOn?: string; expect?: OutputKind },
  onError: ErrorSink,
) {
  try {
    const { graph, result, partial } = await build
    const job: Job = {
      id: await queuePrompt(graph, opts.runOn),
      node: result,
      ...(partial ? { partial } : {}),
      ...(opts.expect ? { expect: opts.expect } : {}),
      name: opts.name,
      kind: opts.kind ?? 'image',
      ...(opts.placer ? { placer: opts.placer } : {}),
      ...(opts.extra ? { extra: opts.extra } : {}),
    }
    const holder = editor.getShape(holderId)
    if (!holder) return
    editor.updateShape({ id: holderId, type: holder.type, meta: { ...holder.meta, job: job as any } })
    await finish(editor, holderId, job, onError)
  } catch (e) {
    const holder = editor.getShape(holderId)
    if (holder?.meta.temp) editor.deleteShape(holderId)
    const msg = e instanceof Error ? e.message : String(e)
    report(holderId, { srcs: [], error: msg })
    onError(msg)
  }
}

export function freeSpot(editor: Editor, w: number, h: number, from?: [number, number], inside?: TLParentId): [number, number] {
  const center = editor.getViewportPageBounds().center
  const boxes = editor.getCurrentPageShapes().filter((s) => s.id !== inside).map((s) => editor.getShapePageBounds(s)!).filter(Boolean)
  let [x, y] = from ?? [center.x - w / 2, center.y - h / 2]
  for (let i = 0; i < 200; i++) {
    const hit = boxes.find((b) => x < b.maxX + GAP && x + w + GAP > b.minX && y < b.maxY + GAP && y + h + GAP > b.minY)
    if (!hit) break
    x = hit.maxX + GAP
  }
  return [x, y]
}

export function spawnHolder(editor: Editor, beside: TLShape, size?: [number, number]): TLShapeId {
  const b = editor.getShapePageBounds(beside)!
  const [w, h] = size ?? [b.w, b.h]
  const [x, y] = freeSpot(editor, w, h, [b.maxX + GAP, b.minY])
  const id = createShapeId()
  editor.createShape({ id, type: GENERATOR, x, y, props: { w, h }, meta: { temp: true } })
  return id
}

export function resumeJobs(editor: Editor, onError: ErrorSink) {
  for (const shape of editor.store.query.records('shape').get()) {
    const job = jobOf(shape)
    if (job) void finish(editor, shape.id, job, onError)
  }
  return editor.sideEffects.registerAfterDeleteHandler('shape', (shape) => {
    const job = jobOf(shape)
    if (job && active.has(job.id) && !settled.has(job.id)) cancelPrompt(job.id).catch((e) => onError(errorText(e)))
  })
}
