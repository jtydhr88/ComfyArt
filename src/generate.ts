import { createShapeId, type Editor, type TLShape, type TLShapeId } from 'tldraw'

import { defaultTarget, loadNamed, loadWorkflow, mediaMeta, refKind, uploadImage, validTarget, viewUrl, type PromptGraph, type RefKind } from './comfy'
import type { LoraPick } from './loras'
import { ask, stripThink } from './llm'
import { freeSpot, spawnHolder, startJob, type ErrorSink, type GenInfo } from './jobs'
import { GENERATOR, type GeneratorShape } from './shapes/GeneratorShape'
import { runMotion } from './film'
import { agentModels, isVideo, modelOf, MOTION } from './models'
import { customFileGraph, customOf, withAlpha } from './customWorkflows'
import { ACTION_MODEL, actionOfModel } from './customActions'
import { runGenerator } from './actionRun'
import { t } from './i18n'
import { applyRefs, PALETTE_MODE, refControlsOf, refHints, refLimit, refModesOf, refStrengthsOf, usableRefs } from './refModes'
import { paletteImage, palettePrompt } from './palette'
import { annotated, randomSeed, type Built } from './workflows'
import { imageToVideoGraph, lipSyncGraph, motionGraph, r2vGraph, snap32, storyboardGraph, t2vGraph, VIDEO_AREAS, videoRefSlots, videoSize, type Scene } from './videoGraphs'
import { ANY_DURATION, SHOTS, STYLES, VIDEO_RATIOS, videoResolution } from './genOptions'
import type { CustomAction } from './customMarkers'
import { expandMentions, MENTION_RE, normalizeMentions, REF_KINDS, remapMentions, sameSlots, type MentionStyle, type RefSlots } from './mentions'

export function scenesOf(shape: GeneratorShape): Scene[] {
  return (shape.meta.scenes as Scene[] | undefined) ?? []
}

export function capRefs(srcs: string[], workflow: string): string[] {
  const slots = videoRefSlots(workflow)
  const count: Record<RefKind, number> = { image: 0, video: 0, audio: 0 }
  return srcs.filter((src) => count[refKind(src)]++ < slots[refKind(src)])
}

const H3_MAX_SECONDS = 3600 / 24

export type VideoMode = 'frames' | 'refs' | 'motion' | 'lipsync' | 'story'
const VIDEO_MODES: VideoMode[] = ['frames', 'refs', 'motion', 'lipsync', 'story']
const CUSTOM_MODES: Partial<Record<CustomAction, VideoMode[]>> = { video: ['frames', 'story'], refVideo: ['refs'], motion: ['motion'], lipsync: ['lipsync'] }
export function videoModesOf(workflow: string): VideoMode[] {
  if (workflow === MOTION) return ['refs']
  const custom = customOf(workflow)
  return (custom && CUSTOM_MODES[custom.action]) || VIDEO_MODES
}
export function videoModeOf(shape: GeneratorShape): VideoMode {
  const meta = shape.meta.videoMode as VideoMode
  const mode = VIDEO_MODES.includes(meta) ? meta : Array.isArray(shape.meta.scenes) ? 'story' : 'frames'
  const modes = videoModesOf(shape.props.workflow)
  return modes.includes(mode) ? mode : modes[0]
}
export function firstFrameOf(shape: GeneratorShape): string | null {
  if (shape.meta.firstFrame !== undefined) return (shape.meta.firstFrame as string | null) ?? null
  return shape.meta.videoMode == null ? refsOf(shape).find((src) => refKind(src) === 'image') ?? null : null
}
export const motionOf = (shape: GeneratorShape) => (shape.meta.motion as string | undefined) ?? null
export const speechOf = (shape: GeneratorShape) => (shape.meta.speech as string | undefined) ?? null
export const isMediaRefs = (shape: GeneratorShape) => isVideo(shape.props.workflow) && videoModeOf(shape) === 'refs'

export function durationRange(workflow: string): [number, number] {
  return modelOf(workflow)?.durations ?? ANY_DURATION
}

export const durationRangeOf = (shape: GeneratorShape) => durationRange(shape.props.workflow)
export const clampDuration = ([min, max]: [number, number], seconds: number) => Math.min(max, Math.max(min, Math.round(seconds) || min))

const SHORT_SIDE: Record<string, number> = { '1K': 1024, '2K': 2048 }

function ratioOf(ratio: string): number {
  const [a, b] = ratio.split(':').map(Number)
  return a / b
}

export function nearestRatio(aspect: number, ratios: string[]): string {
  return ratios.reduce((a, b) => Math.abs(Math.log(ratioOf(b) / aspect)) < Math.abs(Math.log(ratioOf(a) / aspect)) ? b : a)
}

const snap16 =(v: number) => Math.round(v / 16) * 16

export function targetSize({ ratio, resolution, workflow, cw, ch }: GeneratorShape['props']): [number, number] {
  const r = ratioOf(ratio)
  if (isVideo(workflow)) return resolution === 'custom' ? [snap32(cw), snap32(ch)] : videoSize(r, VIDEO_AREAS[videoResolution(resolution)])
  if (resolution === 'custom') return [snap16(cw), snap16(ch)]
  const short = SHORT_SIDE[resolution] ?? 1024
  return r >= 1 ? [snap16(short * r), short] : [short, snap16(short / r)]
}

export function createGenerator(editor: Editor, video = false, props: Partial<GeneratorShape['props']> = {}, focus = true, from?: [number, number]): TLShapeId {
  const id = createShapeId()
  const ratio = props.ratio ?? (video ? VIDEO_RATIOS[0] : '1:1')
  const workflow = props.workflow || agentModels(video)[0].id
  const [w, h] = targetSize({ ...editor.getShapeUtil<GeneratorShape>(GENERATOR).getDefaultProps(), ...props, ratio, workflow })
  const [x, y] = freeSpot(editor, w, h, from)
  editor.createShape({ id, type: GENERATOR, x, y, props: { ...props, w, h, ratio, workflow } })
  if (focus) {
    editor.setCurrentTool('select')
    editor.select(id)
    editor.zoomToSelectionIfOffscreen(64, { animation: { duration: 200 } })
  }
  return id
}

export function refsOf(shape: GeneratorShape): string[] {
  return (shape.meta.refs as string[] | undefined) ?? []
}

const TAGS: Record<RefKind, string> = { image: 'genPanel.tagImage', video: 'genPanel.tagVideo', audio: 'genPanel.tagAudio' }
export const refTag = (kind: RefKind, n: number) => t(TAGS[kind], n)

export function refSlotsOf(shape: GeneratorShape): RefSlots | null {
  const { workflow } = shape.props
  if (actionOfModel(workflow)) return null
  const refs = refsOf(shape)
  if (isVideo(workflow)) {
    if (!isMediaRefs(shape)) return null
    const max = videoRefSlots(workflow)
    return Object.fromEntries(REF_KINDS.map((k) => [k, refs.filter((src) => refKind(src) === k).slice(0, max[k])])) as RefSlots
  }
  const model = modelOf(workflow) ?? agentModels(false)[0]
  return { image: usableRefs(model, refs, refModesOf(shape)).slice(0, refLimit(model)).map((r) => r.src), video: [], audio: [] }
}

function mentionStyleOf(shape: GeneratorShape): MentionStyle {
  if (isVideo(shape.props.workflow)) return customOf(shape.props.workflow) ? 'natural' : 'minimax_tags'
  return modelOf(shape.props.workflow)?.mentions ?? 'natural'
}

export function promptText(shape: GeneratorShape, text: string, style: MentionStyle = mentionStyleOf(shape)): string {
  const slots = refSlotsOf(shape)
  if (!slots) return normalizeMentions(text).replace(MENTION_RE, (_m, kind: RefKind, n: string) => refTag(kind, Number(n)))
  return expandMentions(text, slots, style, refTag)
}

export function trackMentions(editor: Editor) {
  return editor.sideEffects.registerBeforeChangeHandler('shape', (prev, next) => {
    if (next.type !== GENERATOR || (prev.meta === next.meta && prev.props === next.props)) return next
    const shape = next as GeneratorShape
    if (!shape.props.prompt.includes('@')) return next
    const from = refSlotsOf(prev as GeneratorShape)
    const to = refSlotsOf(shape)
    if (!from || !to || sameSlots(from, to) || (refsOf(shape).length && REF_KINDS.every((k) => !to[k].length))) return next
    const prompt = remapMentions(shape.props.prompt, from, to)
    return prompt === shape.props.prompt ? next : { ...shape, props: { ...shape.props, prompt } }
  })
}

export const BASE_STRENGTH = 60

export function baseOf(shape: GeneratorShape): { src: string; strength: number } | null {
  const src = shape.meta.base as string | undefined
  return src ? { src, strength: (shape.meta.strength as number | undefined) ?? BASE_STRENGTH } : null
}

export function lastFrameOf(shape: GeneratorShape): string | null {
  return (shape.meta.lastFrame as string | undefined) ?? null
}

export function colorsOf(shape: GeneratorShape): string[] {
  return (shape.meta.colors as string[] | undefined) ?? []
}

export const negativeOf = (shape: GeneratorShape) => (shape.meta.negative as string | undefined) ?? ''
export const seedOf = (shape: GeneratorShape) => (shape.meta.seed as number | null | undefined) ?? null
export const runOnOf = (shape: GeneratorShape) => validTarget(shape.meta.runOn) ?? defaultTarget()
export const lorasOf = (shape: GeneratorShape) => (shape.meta.loras as LoraPick[] | undefined) ?? []

function applySeed(graph: PromptGraph, seed: number) {
  let pass = 0
  for (const node of Object.values(graph)) {
    if (node.class_type === 'RandomNoise') node.inputs.noise_seed = seed
    if (node.class_type === 'KSampler') node.inputs.seed = seed + pass++
  }
}

function applyLoras(graph: PromptGraph, unet: string, loras: LoraPick[]) {
  const source = JSON.stringify([unet, 0])
  const consumers = Object.values(graph).filter((n) => JSON.stringify(n.inputs.model) === source)
  let model: [string, number] = [unet, 0]
  loras.forEach(({ name, strength }, i) => {
    graph[`lora${i}`] = { class_type: 'LoraLoaderModelOnly', inputs: { model, lora_name: name, strength_model: strength / 100 } }
    model = [`lora${i}`, 0]
  })
  for (const n of consumers) n.inputs.model = model
}

async function caption(spec: string, prompt: string, width: number, height: number): Promise<string> {
  const { system, template } = await loadWorkflow(spec) as unknown as { system: string; template: string }
  return stripThink(await ask(template.replace('{w}', String(width)).replace('{h}', String(height)).replace('{prompt}', prompt), system, []))
}

async function generateGraph(shape: GeneratorShape): Promise<Built> {
  const { count, workflow, transparent, quality, style } = shape.props
  const suffix = (isVideo(workflow) ? SHOTS : STYLES).find(([k]) => k === style)?.[2]
  const refs = refsOf(shape)
  const model = isVideo(workflow) ? null : modelOf(workflow) ?? agentModels(false)[0]
  const colors = isVideo(workflow) ? [] : colorsOf(shape)
  const picked = model ? usableRefs(model, refs, refModesOf(shape)).slice(0, refLimit(model)) : []
  const palette = colors.length && model?.refs && !customOf(model.id) && picked.length < refLimit(model)
    ? viewUrl(await uploadImage(await paletteImage(colors), `palette-mosaic-${colors.join('').replace(/#/g, '')}.png`))
    : null
  const used = palette ? [...picked, { src: palette, mode: PALETTE_MODE }] : picked
  const hints = refHints(used)
  const prompt = [
    [promptText(shape, shape.props.prompt), suffix, transparent && 'isolated subject on a plain white background'].filter(Boolean).join(', '),
    ...hints,
    colors.length > 0 && palettePrompt(colors),
  ].filter(Boolean).join(' ')
  if (isVideo(workflow)) {
    const custom = customOf(workflow)
    const fileFor = (action: CustomAction) => (custom?.action === action ? custom.file : null)
    const size = targetSize(shape.props)
    const range = durationRangeOf(shape)
    const duration = clampDuration(range, shape.props.duration)
    const mode = videoModeOf(shape)
    const first = mode === 'refs' ? null : firstFrameOf(shape)
    const scenes = scenesOf(shape).filter((sc) => sc.prompt.trim())
    if (mode === 'story' && scenes.length) {
      return storyboardGraph(scenes.map((sc) => ({ prompt: [promptText(shape, sc.prompt), suffix].filter(Boolean).join(', '), duration: clampDuration(range, sc.duration) })), size, first ? annotated(first) : null, fileFor('video'))
    }
    if (mode === 'refs' && (refs.length || custom)) return r2vGraph(refs.map((src) => ({ file: annotated(src), kind: refKind(src) })), prompt, size, duration, fileFor('refVideo'))
    const motion = motionOf(shape)
    if (mode === 'motion' && first && motion) return motionGraph(annotated(first), annotated(motion), prompt, size, duration, fileFor('motion'))
    const speech = speechOf(shape)
    if (mode === 'lipsync' && first && speech) {
      const { seconds } = await mediaMeta(speech, 'audio')
      return lipSyncGraph(annotated(first), annotated(speech), prompt, size, Math.min(seconds, H3_MAX_SECONDS), fileFor('lipsync'))
    }
    const last = mode === 'frames' ? lastFrameOf(shape) : null
    return first || last
      ? imageToVideoGraph(first ? annotated(first) : null, prompt, size, duration, last ? annotated(last) : null, fileFor('video'))
      : t2vGraph(prompt, size, duration, fileFor('video'))
  }
  const [width, height] = targetSize(shape.props)
  const customFile = model && customOf(model.id)?.file
  if (model && customFile) {
    const loras = lorasOf(shape)
    const start = baseOf(shape)
    const [image, image2] = picked.map((r) => annotated(r.src))
    return customFileGraph('generate', customFile, { prompt, width, height, count, image, image2, base: start ? annotated(start.src) : undefined, strength: start ? start.strength / 100 : undefined }, (graph, markers, result) => {
      if (loras.length) {
        if (!markers.unet) throw new Error(t('customWorkflows.needsUnet', model.label))
        applyLoras(graph, markers.unet, loras)
      }
      if (transparent) withAlpha(graph, markers, result)
    })
  }
  if (!model) throw new Error('unknown image model')
  const extra = [...model.sizes!, model.steps?.[0], model.negative?.[0], model.refs === 'latent' && 'guider'].filter((n) => typeof n === 'string')
  const { graph, id } = await loadNamed(model.id, 'unet', 'vae', 'prompt', 'size', 'sampler', 'decode', 'save', ...extra)
  graph[id.prompt].inputs[model.prompt!] = model.caption ? await caption(model.caption, prompt, width, height) : prompt
  if (model.negative) graph[id[model.negative[0]]].inputs[model.negative[1]] = negativeOf(shape)
  if (model.lora !== undefined) applyLoras(graph, id.unet, lorasOf(shape))
  applyRefs(graph, id, model, used, refStrengthsOf(shape), refControlsOf(shape), width, height)
  for (const name of model.sizes!) Object.assign(graph[id[name]].inputs, { width, height })
  const batch = model.single ? 1 : count
  graph[id.size].inputs.batch_size = batch
  const base = baseOf(shape)
  if (base) {
    graph.b0 = { class_type: 'LoadImage', inputs: { image: annotated(base.src) } }
    graph.b1 = { class_type: 'ImageScale', inputs: { image: ['b0', 0], upscale_method: 'lanczos', width, height, crop: 'center' } }
    graph.b2 = { class_type: 'VAEEncode', inputs: { pixels: ['b1', 0], vae: [id.vae, 0] } }
    graph.b3 = { class_type: 'RepeatLatentBatch', inputs: { samples: ['b2', 0], amount: batch } }
    graph[id.sampler].inputs.latent_image = ['b3', 0]
    if (graph[id.sampler].class_type === 'KSampler') graph[id.sampler].inputs.denoise = base.strength / 100
    else {
      graph.b4 = { class_type: 'SplitSigmasDenoise', inputs: { sigmas: graph[id.sampler].inputs.sigmas, denoise: base.strength / 100 } }
      graph[id.sampler].inputs.sigmas = ['b4', 1]
    }
  }
  if (model.steps) graph[id[model.steps[0]]].inputs.steps = model.steps[1][quality] ?? model.steps[1].standard
  let image: [string, number] = [id.decode, 0]
  for (let i = 1; i < count / batch; i++) {
    graph[`k${i}`] = { class_type: graph[id.sampler].class_type, inputs: { ...graph[id.sampler].inputs } }
    graph[`d${i}`] = { class_type: 'VAEDecode', inputs: { samples: [`k${i}`, 0], vae: [id.vae, 0] } }
    graph[`j${i}`] = { class_type: 'ImageBatch', inputs: { image1: image, image2: [`d${i}`, 0] } }
    image = [`j${i}`, 0]
  }
  graph[id.save].inputs.images = image
  if (transparent) {
    Object.assign(graph, {
      bg1: { class_type: 'LoadBackgroundRemovalModel', inputs: { bg_removal_name: 'birefnet.safetensors' } },
      bg2: { class_type: 'RemoveBackground', inputs: { bg_removal_model: ['bg1', 0], image } },
      bg3: { class_type: 'InvertMask', inputs: { mask: ['bg2', 0] } },
      bg4: { class_type: 'JoinImageWithAlpha', inputs: { image, alpha: ['bg3', 0] } },
    })
    graph[id.save].inputs.images = ['bg4', 0]
  }
  return { graph, result: id.save }
}

export function generate(editor: Editor, shape: GeneratorShape, onError: ErrorSink) {
  if (shape.props.workflow.startsWith(ACTION_MODEL)) {
    const def = actionOfModel(shape.props.workflow)
    if (!def) return Promise.reject(new Error(t('customActions.gone')))
    return runGenerator(editor, shape, def, runOnOf(shape), onError)
  }
  if (shape.props.workflow === MOTION) return runMotion(editor, shape)
  const kind = isVideo(shape.props.workflow) ? 'video' : 'image'
  const name = promptText(shape, (videoModeOf(shape) === 'story' && scenesOf(shape)[0]?.prompt) || shape.props.prompt, 'natural')
  const seed = seedOf(shape) ?? randomSeed()
  const built = generateGraph(shape).then((b) => { applySeed(b.graph, seed); return b })
  return startJob(editor, shape.id, built, { name: name.slice(0, 32), kind, extra: { seed }, runOn: runOnOf(shape) }, onError)
}

export function genInfoOf(shape: TLShape): GenInfo | null {
  return (shape.meta.gen as GenInfo | undefined) ?? null
}

function settingsOf(info: GenInfo): Partial<GeneratorShape['props']> {
  return {
    prompt: info.prompt ?? '',
    ...(info.ratio ? { ratio: info.ratio } : {}),
    ...(info.resolution ? { resolution: info.resolution } : {}),
    ...(info.duration ? { duration: info.duration } : {}),
    ...(info.workflow ? { workflow: info.workflow } : {}),
    ...info.settings,
  }
}

const inputsOf = (info: GenInfo) => info.inputs ?? (info.refs ? { refs: info.refs } : {})

export function remix(editor: Editor, shape: TLShape) {
  const info = genInfoOf(shape)
  if (!info?.prompt) return
  const id = createGenerator(editor, isVideo(info.workflow ?? ''), settingsOf(info))
  editor.updateShape<GeneratorShape>({ id, type: GENERATOR, meta: inputsOf(info) })
}

export function regenerate(editor: Editor, shape: TLShape, onError: ErrorSink) {
  const info = genInfoOf(shape)
  if (!info?.prompt) return
  const holder = spawnHolder(editor, shape)
  editor.updateShape<GeneratorShape>({ id: holder, type: GENERATOR, props: { ...settingsOf(info), count: 1 }, meta: { temp: true, ...inputsOf(info) } })
  return generate(editor, editor.getShape<GeneratorShape>(holder)!, onError)
}
