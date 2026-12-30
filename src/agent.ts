import { atom, createShapeId, type Editor, type TLAsset, type TLImageShape, type TLShape, type TLShapeId, type TLVideoShape } from 'tldraw'

import { commentTarget } from './actions'
import { filmNote } from './filmPlace'
import { follow } from './follow'
import { agentReady, botEnabledAtom, logDirect, sendMessage, settingsAtom, type BotBlock, type SendInput } from './bot'
import { capRefs, clampDuration, createGenerator, generate, nearestRatio } from './generate'
import { RATIOS, VIDEO_RATIOS } from './genOptions'
import { isViewUrl, refFromUrl, uploadImage, viewUrl, type RefKind } from './comfy'
import { fileSrc, freeSpot, placeMedia, toMedia, type ErrorSink } from './jobs'
import { describeItem, itemImages, linkedKit, type LibraryItem } from './library'
import { ask, ocrLines, parseJson } from './llm'
import { AUDIO, AUDIO_SIZE, type AudioShape } from './shapes/EmbedShapes'
import { refFrameContents, refFrameOf, refLinkedOf } from './chatFrame'
import { memoryPrompt } from './memory'
import { modelOf } from './models'
import type { CommentShape } from './shapes/CommentShape'
import { GENERATOR, type GeneratorShape } from './shapes/GeneratorShape'
import type { Skill } from './skills'
import { t } from './i18n'

export type AgentMode = 'agent' | 'image' | 'video'

export const draftAtom = atom('agent draft', '')
export const extraRefsAtom = atom<TLShapeId[]>('agent refs', [])
export const agentModeAtom = atom<AgentMode>('agent mode', 'agent')
export const kitsAtom = atom<LibraryItem[]>('agent kits', [])

export type RefShape = TLImageShape | TLVideoShape | AudioShape
export interface ChatDoc { src: string; name: string }

export const docsAtom = atom<ChatDoc[]>('agent docs', [])
export const DOC_ACCEPT = '.pdf,.docx,.md,.markdown,.txt,.json'
export const isRefShape = (s: TLShape): s is RefShape => s.type === 'image' || s.type === 'video' || s.type === AUDIO

export const srcOf = (editor: Editor, shape: RefShape): string | null => fileSrc(editor, shape)

export function refKindOf(shape: RefShape): RefKind {
  return shape.type === AUDIO ? 'audio' : shape.type
}

function mediaName(editor: Editor, shape: RefShape): string {
  if (shape.type === AUDIO) return shape.props.name
  const asset = shape.props.assetId ? editor.getAsset(shape.props.assetId) : null
  return (asset?.type === shape.type && asset.props.name) || ''
}

const REF_LONG = 512
const isDoc = (f: File) => DOC_ACCEPT.split(',').some((ext) => f.name.toLowerCase().endsWith(ext))

export async function uploadRefs(editor: Editor, files: File[]) {
  for (const f of files) {
    const kind = f.type.startsWith('video/') ? 'video' : f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'audio' : null
    if (!kind && !isDoc(f)) continue
    const ref = await uploadImage(f, f.name)
    if (!kind) {
      docsAtom.set([...docsAtom.get(), { src: viewUrl(ref), name: f.name }])
      continue
    }
    let id: TLShapeId
    if (kind === 'audio') {
      id = createShapeId()
      const [x, y] = freeSpot(editor, ...AUDIO_SIZE)
      editor.createShape({ id, type: AUDIO, x, y, props: { src: viewUrl(ref), name: f.name } })
    } else {
      const m = await toMedia(ref, kind)
      const w = Math.min(m.w, REF_LONG)
      id = placeMedia(editor, m, f.name, ...freeSpot(editor, w, w * m.h / m.w), w)
    }
    follow(editor, [id])
    extraRefsAtom.set([...extraRefsAtom.get().filter((x) => x !== id), id])
  }
}

export async function addMediaRefs(editor: Editor, assets: TLAsset[]) {
  for (const asset of assets) {
    const src = asset.props.src
    if (!src || (asset.type !== 'image' && asset.type !== 'video')) continue
    let id = editor.getCurrentPageShapes().find((s) => isRefShape(s) && (srcOf(editor, s) === src || (s.type !== AUDIO && s.props.assetId === asset.id)))?.id
    if (!id && src.startsWith('data:')) {
      const blob = await (await fetch(src)).blob()
      await uploadRefs(editor, [new File([blob], asset.props.name, { type: blob.type })])
      continue
    }
    if (!id) {
      if (!isViewUrl(src)) continue
      const m = await toMedia(refFromUrl(src), asset.type)
      const center = editor.getViewportPageBounds().center
      const w = Math.min(m.w, REF_LONG)
      id = placeMedia(editor, m, asset.props.name, center.x - w / 2, center.y - w * m.h / m.w / 2, w)
    }
    extraRefsAtom.set([...extraRefsAtom.get().filter((x) => x !== id), id])
  }
}

export async function sendToAgent(editor: Editor, text: string, refs: RefShape[], skill: Skill | null, kits: LibraryItem[] = [], docs: ChatDoc[] = [], context = '', files: SendInput['refs'] = []) {
  await agentReady()
  const linked = linkedKit(editor.getDocumentSettings().meta.brandKit)
  if (linked && !kits.some((k) => k.id === linked.id)) kits = [...kits, linked]
  const frame = refLinkedOf(editor) ? refFrameOf(editor) : null
  if (frame) {
    const { media, notes } = refFrameContents(editor, frame)
    const extra = media.filter((s): s is RefShape => isRefShape(s) && !refs.some((r) => r.id === s.id))
    const first = refs.length + 1
    const last = refs.length + extra.length
    const items = extra.length ? ` Attached ${first === last ? `item ${first} comes` : `items ${first}-${last} come`} from it.` : ''
    const said = notes.length ? ` Notes in it: ${notes.map((n) => `"${n}"`).join('; ')}.` : ''
    if (items || said) context = [context, `[Linked reference frame "${frame.props.name}" (${frame.id}): follow it as the reference for this work.${items}${said}]`].filter(Boolean).join('\n')
    refs = [...refs, ...extra]
  }
  const films = await Promise.all(refs.map((r, i) => filmNote(editor, r, i + 1)))
  context = [context, ...films].filter(Boolean).join('\n')
  const sent = refs.flatMap((r) => {
    const src = srcOf(editor, r)
    return src ? [{ id: r.id, src, name: mediaName(editor, r), kind: refKindOf(r) }] : []
  })
  return sendMessage({
    text,
    refs: [...sent, ...files],
    docs,
    kits: kits.map((k) => ({ name: k.name, description: describeItem(k), images: itemImages(k) })),
    ...(skill ? { skill: skill.name } : {}),
    memory: settingsAtom.get()['memory-enabled'] === false ? '' : memoryPrompt(),
    ...(context ? { context } : {}),
  })
}

export function commentNotes(editor: Editor, comments: CommentShape[]) {
  const images: TLImageShape[] = []
  const lines = comments.map((c) => {
    const text = `- ${c.props.text.trim()}`
    const target = commentTarget(editor, c)
    if (!target) return text
    if (!images.some((s) => s.id === target.shape.id)) images.push(target.shape)
    const r = target.region
    return `${text} [on ${target.shape.id}, region x=${Math.round(r.x)} y=${Math.round(r.y)} w=${Math.round(r.w)} h=${Math.round(r.h)} of ${target.src.w}×${target.src.h} px]`
  })
  return { text: lines.join('\n'), images }
}

export function commentsToChat(editor: Editor, comments: CommentShape[]) {
  const { text, images } = commentNotes(editor, comments)
  draftAtom.set([draftAtom.get(), text].filter(Boolean).join('\n'))
  extraRefsAtom.set([...new Set([...extraRefsAtom.get(), ...images.map((s) => s.id)])])
}

export type DirectSettings = Partial<GeneratorShape['props']>
export const directSettingsAtom = atom<Record<'image' | 'video', DirectSettings>>('direct settings', { image: {}, video: {} })

export interface DirectRun { refs: RefShape[]; prompt: string; target?: TLShapeId; near?: TLShapeId }

const RESULT_GAP = 40

function startDirect(editor: Editor, run: DirectRun, video: boolean, onError: ErrorSink): BotBlock {
  const refs = run.refs.filter((r): r is TLImageShape => r.type === 'image')
  const settings = directSettingsAtom.get()[video ? 'video' : 'image']
  const picked = settings.ratio ?? (video ? VIDEO_RATIOS[0] : '1:1')
  const target = refs.find((r) => r.id === run.target)
  const first = target ?? refs[0]
  const ratio = video && first ? nearestRatio(first.props.w / first.props.h, VIDEO_RATIOS) : target ? nearestRatio(target.props.w / target.props.h, RATIOS) : picked
  const media = video && run.refs.some((r) => r.type !== 'image')
  const at = run.target ?? run.near
  const near = at && editor.getShapePageBounds(at)
  const holder = createGenerator(editor, video, { ...settings, prompt: run.prompt, ratio }, false, near ? [near.x, near.maxY + RESULT_GAP] : undefined)
  const srcs = media ? capRefs(run.refs.flatMap((r) => srcOf(editor, r) ?? []), editor.getShape<GeneratorShape>(holder)!.props.workflow) : (video && target ? [target] : refs).flatMap((r) => srcOf(editor, r) ?? []).slice(0, video ? 1 : undefined)
  if (srcs.length) editor.updateShape<GeneratorShape>({ id: holder, type: GENERATOR, meta: media ? { refs: srcs, videoMode: 'refs' } : video ? { firstFrame: srcs[0], videoMode: 'frames' } : { refs: srcs } })
  void generate(editor, editor.getShape<GeneratorShape>(holder)!, onError)
  const model = modelOf(editor.getShape<GeneratorShape>(holder)!.props.workflow)?.label
  return {
    type: 'task',
    label: t('agent.directLabel', video ? t('dock.videoGeneration') : t('dock.imageGeneration'), ratio),
    holder,
    detail: { tool: video ? 'generate_video' : 'generate_image', prompt: run.prompt, ...(model ? { model } : {}), params: { aspect_ratio: ratio, ...(srcs.length ? { references: srcs.length } : {}) } },
  }
}

export function eachRuns(refs: RefShape[], targets: RefShape[], promptFor: (runRefs: RefShape[]) => string): DirectRun[] {
  if (!targets.length) return [{ refs, prompt: promptFor(refs) }]
  return targets.map((target) => {
    const runRefs = refs.filter((r) => r === target || !targets.includes(r))
    return { refs: runRefs, prompt: promptFor(runRefs), target: target.id }
  })
}

export async function generateDirect(editor: Editor, text: string, runs: DirectRun[], video: boolean, onError: ErrorSink) {
  const blocks = runs.map((run) => startDirect(editor, run, video, onError))
  if (botEnabledAtom.get()) await logDirect(text, blocks)
}

export function eachLine(refs: RefShape[], targets: RefShape[]): string {
  const n = (list: RefShape[]) => list.map((r) => refs.indexOf(r) + 1).join(', ')
  const shared = refs.filter((r) => !targets.includes(r))
  return `[Do this separately for each of attached items ${n(targets)}: one result per item, placed next to it${shared.length ? `, reusing attached items ${n(shared)} in every result` : ''}.]`
}

const storySystem = ([min, max]: [number, number]) => `Split a video idea into a storyboard. Reply with ONE JSON object and nothing else: {"scenes": [{"prompt": "<detailed English shot description with camera motion and sound>", "duration": <whole seconds from ${min} to ${max}>}]}. Use as many scenes as the idea needs and keep characters and style consistent.`

export async function planStoryboard(idea: string, durations: [number, number]): Promise<{ prompt: string; duration: number }[]> {
  const scenes = parseJson(await ask(idea, storySystem(durations), []))?.scenes
  if (!Array.isArray(scenes)) throw new Error(t('agent.smartStoryboardFailedPleaseTry'))
  return scenes.filter((s) => s?.prompt).map((s) => ({ prompt: String(s.prompt), duration: clampDuration(durations, Number(s.duration)) }))
}

export async function extractText(editor: Editor, shape: TLImageShape): Promise<string> {
  const src = srcOf(editor, shape)
  if (!src) return ''
  return (await ocrLines(src)).join('\n')
}
