import { react, type Editor, type TLImageShape, type TLShapeId, type TLVideoShape } from 'tldraw'

import * as actions from './actions'
import { ACTION_HANDLERS } from './actionAgent'
import { generateAudio, imageTo3d, musicModels, viewsTo3d, voices } from './assetGen'
import { editElements } from './elements'
import { bakeToImage, createMockup } from './mockup'
import { api } from './comfy'
import { agentViews, LAYOUT_HANDLERS, shapeOf, UNLISTED_IMAGE, type Args, type Handler } from './botLayout'
import { placeInChatFrame } from './chatFrame'
import { NO_FILMS } from './film'
import { placeFilm, readFilm } from './filmPlace'
import { agentAsked, follow } from './follow'
import { capRefs, clampDuration, createGenerator, durationRange, generate, videoModesOf } from './generate'
import { customOf, customWorkflowCommand } from './customWorkflows'
import { EXTEND_DURATIONS, RATIOS, VIDEO_RATIOS } from './genOptions'
import { isListedView } from './htmlViews'
import { VIDEO_TARGETS, videoRefSlots } from './videoGraphs'
import { transcribeAudio } from './llm'
import { mergeErrors } from './missingNode'
import { type ErrorSink, errorText, fileSrc, resultsAtom, spotBeside } from './jobs'
import { agentModels } from './models'
import { GAP } from './placement'
import { modesFor } from './refModes'
import { AUDIO } from './shapes/EmbedShapes'
import { GENERATOR, type GeneratorShape } from './shapes/GeneratorShape'
import { MOCKUP, type MockupShape } from './shapes/MockupShape'
import { vectorize } from './vectorize'
import type { Edit, TransitionType } from './videoEdit'
import type { Crop } from './workflows'
import { CLIENT_ID, onComfyEvent, onReconnect } from './ws'

const AUDIO_MAX_SECONDS = 1000

function imageOf(editor: Editor, id: unknown): TLImageShape {
  const shape = shapeOf(editor, id)
  if (shape.type !== 'image') throw new Error(`${shape.id} is a ${shape.type}, not an image`)
  return shape as TLImageShape
}

function videoOf(editor: Editor, id: unknown): TLVideoShape {
  const shape = shapeOf(editor, id)
  if (shape.type !== 'video') throw new Error(`${shape.id} is a ${shape.type}, not a video`)
  return shape as TLVideoShape
}

function regionOf(args: Args): Crop {
  const r = { x: Number(args.x) || 0, y: Number(args.y) || 0, w: Number(args.width), h: Number(args.height) }
  if (!(r.w > 0 && r.h > 0)) throw new Error('width and height must be positive image pixels')
  return r
}

function place(editor: Editor, id: TLShapeId, args: Args, chat: string) {
  const shape = editor.getShape(id)!
  if (args.frame) {
    const frame = shapeOf(editor, args.frame)
    if (frame.type !== 'frame') throw new Error(`${frame.id} is not a frame`)
    editor.reparentShapes([id], frame.id)
    editor.updateShape({ id, type: shape.type, x: GAP, y: GAP })
  } else if (args.near) {
    const near = shapeOf(editor, args.near)
    const { w, h } = editor.getShapePageBounds(id)!
    const { parentId, ...at } = spotBeside(editor, near, w, h, id)
    editor.reparentShapes([id], parentId)
    editor.updateShape({ id, type: shape.type, ...at, meta: { ...shape.meta, beside: near.id } })
  } else if (chat) {
    return placeInChatFrame(editor, id, chat)
  }
  follow(editor, [id])
}

function toChat(editor: Editor, chat: string, holder: TLShapeId | undefined) {
  const result = started(editor, holder)
  if (chat) placeInChatFrame(editor, holder!, chat)
  return result
}

function refUrls(editor: Editor, refs: unknown, allowed: Set<string>): string[] {
  if (!Array.isArray(refs)) return []
  return refs.map((r) => {
    if (typeof r === 'string' && /^(\/|https?:)/.test(r)) {
      if (!isListedView(r, allowed, location.href)) throw new Error(`${r}: ${UNLISTED_IMAGE}`)
      return r
    }
    const src = fileSrc(editor, shapeOf(editor, r))
    if (!src) throw new Error(`${r} has no image`)
    return src
  })
}

function editOf(editor: Editor, args: Args): Edit {
  if (!Array.isArray(args.clips) || !args.clips.length) throw new Error('clips: give at least one {id, start, end}')
  const clips = args.clips.map((c: Args) => {
    const src = fileSrc(editor, videoOf(editor, c.id))
    if (!src) throw new Error(`${c.id} has no video file`)
    const start = Number(c.start) || 0
    const end = Number(c.end)
    if (!(end > start)) throw new Error(`clip ${c.id}: end must be after start (seconds in the source video)`)
    return { src, start, end, speed: Number(c.speed) || 1, volume: c.volume == null ? 1 : Number(c.volume) }
  })
  const types: TransitionType[] = ['none', 'fade', 'black', 'white']
  const transitions = clips.slice(1).map((_, i) => {
    const tr = Array.isArray(args.transitions) ? args.transitions[i] : null
    if (tr && !types.includes(tr.type)) throw new Error(`transition type must be one of ${types.join(', ')}`)
    return { type: (tr?.type ?? 'none') as TransitionType, duration: Number(tr?.duration) || 0.5 }
  })
  let music: Edit['music'] = null
  if (args.music) {
    const shape = shapeOf(editor, args.music.id)
    if (shape.type !== AUDIO) throw new Error(`${shape.id} is a ${shape.type}, not an audio element`)
    const src = fileSrc(editor, shape)!
    music = { src, name: String((shape.props as { name?: string }).name ?? ''), start: Number(args.music.start) || 0, volume: args.music.volume == null ? 1 : Number(args.music.volume), fadeOut: Math.max(0, Number(args.music.fade_out) || 0) }
  }
  const subtitles = (Array.isArray(args.captions) ? args.captions : []).map((c: Args, i: number) => ({
    id: `c${i}`, text: String(c.text), start: Number(c.start) || 0, end: Number(c.end), size: Number(c.size) || 56, color: String(c.color ?? '#FFFFFF'),
  }))
  return { clips, transitions, subtitles, music }
}

async function startGenerator(editor: Editor, video: boolean, args: Args, onError: ErrorSink, chat: string) {
  const listed = await agentViews(editor, args)
  const models = agentModels(video)
  const wantsRefs = !video && Array.isArray(args.refs) && args.refs.length > 0
  const media = video ? [...refUrls(editor, args.reference_images, listed), ...refUrls(editor, args.reference_videos, listed), ...refUrls(editor, args.reference_audios, listed)] : []
  const motion = video && args.motion_video ? refUrls(editor, [args.motion_video], listed)[0] : null
  const speech = video && args.speech_audio ? refUrls(editor, [args.speech_audio], listed)[0] : null
  if ((motion || speech) && !args.first_frame) throw new Error(`${motion ? 'motion_video' : 'speech_audio'} needs first_frame: the image of the person`)
  const mode = motion ? 'motion' : speech ? 'lipsync' : media.length ? 'refs' : null
  const runs = (id: string) => videoModesOf(id).includes(mode ?? 'frames')
  const model = args.model ? models.find((m) => m.id === args.model) : (wantsRefs && models.find((m) => m.refs)) || (video && models.find((m) => runs(m.id))) || models[0]
  if (!model) throw new Error(`unknown model ${JSON.stringify(args.model)} — see list_models`)
  if (video && !runs(model.id)) throw new Error(`${model.label} cannot run ${mode ?? 'first/last frame'} videos; pick a model from list_models that supports it`)
  const modes = Array.isArray(args.ref_modes) ? args.ref_modes.map(String) : []
  const allowed = modesFor(model).map((m) => m.id)
  const bad = modes.find((m: string) => m && !allowed.includes(m))
  if (bad) throw new Error(`${model.label} has no ref mode ${JSON.stringify(bad)}; it supports ${allowed.join(', ') || 'none'}`)
  if (wantsRefs && !model.refs && !(model.control && args.refs.every((_: unknown, i: number) => modes[i]))) throw new Error(`${model.label} does not accept refs; use a model with accepts_refs from list_models, give every ref a structure ref_mode, or drop refs`)
  const ratios = video ? VIDEO_RATIOS : RATIOS
  if (args.ratio && !ratios.includes(args.ratio)) throw new Error(`ratio must be one of ${ratios.join(', ')}`)
  const props = video
    ? { prompt: String(args.prompt), workflow: model.id, ratio: args.ratio ?? ratios[0], duration: clampDuration(durationRange(model.id), Number(args.duration)) }
    : { prompt: String(args.prompt), workflow: model.id, ratio: args.ratio ?? '1:1', count: Math.min(4, Math.max(1, Number(args.count) || 1)) }
  const refs = !video ? refUrls(editor, args.refs, listed) : mode === 'refs' ? capRefs(media, model.id) : []
  const first = video && mode !== 'refs' && args.first_frame ? refUrls(editor, [args.first_frame], listed)[0] : null
  const meta = {
    temp: true,
    quiet: true,
    ...(video ? { videoMode: mode ?? 'frames' } : {}),
    ...(first ? { firstFrame: first } : {}),
    ...(motion ? { motion } : {}),
    ...(speech ? { speech } : {}),
    ...(refs.length ? { refs } : {}),
    ...(!video && modes.length ? { refModes: Object.fromEntries(refs.flatMap((src, i) => (modes[i] ? [[src, modes[i]]] : []))) } : {}),
    ...(!video && args.base ? { base: refUrls(editor, [args.base], listed)[0], strength: Number(args.base_strength) || 60 } : {}),
    ...(video && !mode && args.last_frame ? { lastFrame: refUrls(editor, [args.last_frame], listed)[0] } : {}),
  }
  const id = createGenerator(editor, video, props, false)
  editor.updateShape<GeneratorShape>({ id, type: GENERATOR, meta })
  place(editor, id, args, chat)
  void generate(editor, editor.getShape<GeneratorShape>(id)!, onError)
  return { ids: [id], model: model.id, note: 'call wait_generation with these ids' }
}

function started(editor: Editor, holder: TLShapeId | undefined) {
  if (!holder) throw new Error('that shape has no source media to work on')
  const shape = editor.getShape(holder)!
  editor.updateShape({ id: holder, type: shape.type, meta: { ...shape.meta, quiet: true } })
  return { ids: [holder], note: 'call wait_generation with these ids' }
}

function shapesWithSrc(editor: Editor, srcs: string[]): string[] {
  const all = editor.store.query.records('shape').get()
  return srcs.flatMap((src) => all.filter((s) => fileSrc(editor, s) === src).map((s) => s.id))
}

function waitResults(editor: Editor, ids: string[], timeout: number) {
  const unknown = new Set(ids.filter((id) => !resultsAtom.get()[id] && !editor.getShape(id as TLShapeId)))
  const settle = () => {
    const results = resultsAtom.get()
    return ids.map((id) => {
      const r = results[id]
      if (!r) return { id, status: unknown.has(id) ? 'unknown id' : 'running' }
      return r.error ? { id, status: 'error', error: r.error } : { id, status: 'done', urls: r.srcs, shapes: r.shapes ?? shapesWithSrc(editor, r.srcs) }
    })
  }
  return new Promise<object>((resolve) => {
    let stop = () => { }
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      stop()
      const results = settle()
      resolve({ status: results.some((r) => r.status === 'running') ? 'running' : 'done', results: mergeErrors(results) })
    }
    const timer = setTimeout(finish, timeout * 1000)
    stop = react('wait generation', () => {
      if (settle().every((r) => r.status !== 'running')) queueMicrotask(finish)
    })
  })
}

const HANDLERS: Record<string, Handler> = {
  ...LAYOUT_HANDLERS,
  ...ACTION_HANDLERS,
  list_models: () => ({
    image: agentModels(false).map((m) => ({ id: m.id, label: m.label, desc: m.desc, accepts_refs: !!m.refs, ratios: RATIOS })),
    video: agentModels(true).map((m) => {
      const modes = videoModesOf(m.id)
      const slots = modes.includes('refs') ? videoRefSlots(m.id) : { image: 0, video: 0, audio: 0 }
      return { id: m.id, label: m.label, desc: m.desc, accepts_first_frame: modes.includes('frames'), max_reference_images: slots.image, max_reference_videos: slots.video, max_reference_audios: slots.audio, motion_control: modes.includes('motion'), lip_sync: modes.includes('lipsync'), ratios: VIDEO_RATIOS, duration_range: durationRange(m.id) }
    }),
    music: musicModels(),
  }),
  generate_image: (editor, args, onError, chat) => startGenerator(editor, false, args, onError, chat),
  generate_video: (editor, args, onError, chat) => startGenerator(editor, true, args, onError, chat),
  edit_video: (editor, args, onError) => {
    const edit = editOf(editor, args)
    return started(editor, actions.editVideo(editor, videoOf(editor, args.clips[0].id), edit, onError))
  },
  edit_image: (editor, args, onError) => started(editor, actions.quickEdit(editor, imageOf(editor, args.id), String(args.prompt), onError)),
  animate_image: (editor, args, onError) => started(editor, actions.animate(editor, imageOf(editor, args.id), String(args.prompt), onError, args.loop !== false)),
  upscale_image: (editor, args, onError) => {
    const factor = args.factor === 4 ? 4 : 2
    const shape = imageOf(editor, args.id)
    return started(editor, args.creative ? actions.creativeUpscale(editor, shape, factor, String(args.style ?? ''), 0.3, onError) : actions.upscale(editor, shape, factor, onError))
  },
  remove_background: (editor, args, onError) => started(editor, actions.cutout(editor, imageOf(editor, args.id), onError)),
  expand_image: (editor, args, onError) => started(editor, actions.expand(editor, imageOf(editor, args.id),
    { l: Number(args.left) || 0, t: Number(args.top) || 0, r: Number(args.right) || 0, b: Number(args.bottom) || 0 }, String(args.prompt ?? ''), onError)),
  split_layers: (editor, args, onError) => started(editor, actions.splitLayers(editor, imageOf(editor, args.id), Number(args.layers) || 4, String(args.prompt ?? ''), onError)),
  change_angle: (editor, args, onError) => started(editor, actions.angles(editor, imageOf(editor, args.id), Number(args.horizontal) || 0, Number(args.vertical) || 0, Number(args.zoom) || 1, onError)),
  replace_text: (editor, args, onError) => started(editor, actions.editText(editor, imageOf(editor, args.id), [[String(args.from), String(args.to)]], onError)),
  edit_region: (editor, args, onError) => started(editor, actions.editRegion(editor, imageOf(editor, args.id), regionOf(args), String(args.prompt), onError)),
  erase_region: (editor, args, onError) => started(editor, actions.eraseRegion(editor, imageOf(editor, args.id), regionOf(args), onError)),
  move_object: (editor, args, onError) => {
    if (!args.object && (args.x == null || args.y == null)) throw new Error('give object (what to move) or x/y (a point on it, image pixels)')
    const target = args.object ? { text: String(args.object) } : { x: Number(args.x), y: Number(args.y) }
    return started(editor, actions.moveTarget(editor, imageOf(editor, args.id), target, Number(args.dx) || 0, Number(args.dy) || 0, onError))
  },
  style_transfer: async (editor, args, onError) => started(editor, actions.styleTransfer(editor, imageOf(editor, args.id), String(args.style ?? ''), args.ref ? refUrls(editor, [args.ref], await agentViews(editor, args))[0] : null, onError)),
  vectorize_image: async (editor, args, onError) => (args.mode === 'ai'
    ? started(editor, actions.vectorize(editor, imageOf(editor, args.id), onError))
    : { id: await vectorize(editor, imageOf(editor, args.id)) }),
  extend_video: (editor, args, onError) => started(editor, actions.extendVideo(editor, videoOf(editor, args.id), String(args.prompt), EXTEND_DURATIONS.includes(args.duration) ? args.duration : EXTEND_DURATIONS[0], onError)),
  upscale_video: (editor, args, onError) => {
    const long = (VIDEO_TARGETS.find(([label]) => label === args.target) ?? VIDEO_TARGETS[0])[1]
    return started(editor, actions.upscaleVideo(editor, videoOf(editor, args.id), long, onError))
  },
  remove_video_background: (editor, args, onError) => started(editor, actions.cutoutVideo(editor, videoOf(editor, args.id), onError)),
  generate_music: (editor, args, onError, chat) => {
    const model = args.model ? musicModels().find((m) => m.id === args.model) : musicModels()[0]
    if (!model) throw new Error(`unknown music model ${JSON.stringify(args.model)} — see list_models`)
    return toChat(editor, chat, generateAudio(editor, {
      kind: 'music', model: model.id, prompt: String(args.prompt), lyrics: String(args.lyrics ?? ''), seconds: Math.min(model.maxSeconds, Math.max(1, Number(args.duration) || 30)),
      ...(args.bpm ? { bpm: Number(args.bpm) } : {}), ...(args.language ? { language: String(args.language) } : {}), ...(args.key ? { key: String(args.key) } : {}),
    }, onError, true))
  },
  generate_sound_effect: (editor, args, onError, chat) => toChat(editor, chat, generateAudio(editor, { kind: 'sfx', prompt: String(args.prompt), seconds: Math.min(AUDIO_MAX_SECONDS, Math.max(1, Number(args.duration) || 8)) }, onError, true)),
  text_to_speech: (editor, args, onError, chat) => {
    if (args.reference) {
      const shape = shapeOf(editor, args.reference)
      if (shape.type !== AUDIO) throw new Error(`${shape.id} is not an audio shape`)
      return toChat(editor, chat, generateAudio(editor, { kind: 'clone', text: String(args.text), reference: fileSrc(editor, shape)! }, onError, true))
    }
    if (args.voice && !voices().includes(args.voice)) throw new Error(`voice must be one of ${voices().join(', ')}`)
    return toChat(editor, chat, generateAudio(editor, { kind: 'speech', text: String(args.text), voice: args.voice ?? voices()[0] }, onError, true))
  },
  edit_elements: (editor, args, onError) => started(editor, editElements(editor, imageOf(editor, args.id), onError)),
  create_mockup: (editor, args, onError) => started(editor, createMockup(editor, imageOf(editor, args.id), onError)),
  place_design: async (editor, args) => {
    const shape = shapeOf(editor, args.id)
    if (shape.type !== MOCKUP) throw new Error(`${shape.id} is not a mockup — make one with create_mockup`)
    const p = (shape as MockupShape).props
    const num = (v: unknown, fallback: number) => (v == null ? fallback : Number(v))
    editor.updateShape<MockupShape>({
      id: shape.id as MockupShape['id'], type: MOCKUP,
      props: {
        ...(args.design ? { design: refUrls(editor, [args.design], await agentViews(editor, args))[0] } : {}),
        x: num(args.x, p.x), y: num(args.y, p.y), scale: num(args.scale, p.scale),
        rotation: (num(args.rotation, (p.rotation * 180) / Math.PI) * Math.PI) / 180, warp: num(args.warp, p.warp),
      },
    })
    return args.bake ? { image: await bakeToImage(editor, editor.getShape<MockupShape>(shape.id as MockupShape['id'])!) } : { updated: shape.id }
  },
  image_to_3d: (editor, args, onError) => started(editor, Array.isArray(args.views) && args.views.length
    ? viewsTo3d(editor, args.views.map((v: unknown) => imageOf(editor, v)), onError)
    : imageTo3d(editor, imageOf(editor, args.id), onError, args.model === 'pixal3d' ? 'pixal3d' : customOf(String(args.model ?? ''))?.action === 'model3d' ? args.model : 'trellis2')),
  place_film: (editor, args, onError, chat) => placeFilm(editor, args, onError, chat),
  film_values: (editor, args) => readFilm(editor, String(args.film)),
  make_film: (_editor, _args, onError) => {
    onError(NO_FILMS)
    throw new Error(NO_FILMS)
  },
  transcribe_audio: async (editor, args) => transcribeAudio(refUrls(editor, [args.audio], await agentViews(editor, args))[0], Number(args.timeout_s)),
  custom_workflow: (_editor, args) => customWorkflowCommand(args),
  wait_generation: (editor, args) => waitResults(editor, (args.ids ?? []).map(String), Number(args.timeout_s) || 60),
}

export function registerCommandBus(editor: Editor, project: string, isStale: () => boolean, onError: ErrorSink) {
  const announce = () => api('/comfyart/mcp_page', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: CLIENT_ID, project }) }).catch((e) => onError(errorText(e)))
  void announce()
  const stops = [
    onReconnect(() => void announce()),
    onComfyEvent('comfyart-mcp-command', (msg: { id: string; action: string; project: string; chat?: string; args: Args }) => {
      if (msg.project !== project || isStale()) return
      const handler = HANDLERS[msg.action]
      const reply = (body: object) => api('/comfyart/mcp_command_result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command_id: msg.id, ...body }) })
        .catch((e) => onError(errorText(e)))
      if (!handler) return void reply({ ok: false, error: `unknown command ${msg.action}` })
      if (!msg.chat) agentAsked()
      editor.markHistoryStoppingPoint(`agent:${msg.action}`)
      Promise.resolve()
        .then(() => handler(editor, msg.args ?? {}, onError, msg.chat ?? ''))
        .then((result) => reply({ ok: true, result }), (e) => reply({ ok: false, error: errorText(e) }))
    }),
  ]
  return () => stops.forEach((stop) => stop())
}
