import { titleTags } from './actionkit/catalog'
import type { PromptGraph, RefKind } from './comfy'
import { t } from './i18n'

export type CustomAction = 'generate' | 'edit' | 'style' | 'inpaint' | 'expand' | 'upscale' | 'cutout' | 'vectorize' | 'erase' | 'angles' | 'layers' | 'video' | 'animate' | 'creativeUpscale' | 'refVideo' | 'motion' | 'lipsync' | 'extend' | 'videoUpscale' | 'videoCutout' | 'model3d' | 'views' | 'music' | 'speech' | 'clone' | 'sfx'
type SlotMarker = 'image' | 'image2' | 'image3' | 'image4' | 'image5' | 'image6' | 'image7' | 'image8' | 'image9' | 'video' | 'video2' | 'video3' | 'audio' | 'audio2' | 'audio3'
export type Marker = SlotMarker | 'base' | 'front' | 'left' | 'back' | 'right' | 'mask' | 'last' | 'prompt' | 'lyrics' | 'size' | 'width' | 'height' | 'count' | 'seconds' | 'strength' | 'unet' | 'save'

export type CustomGroup = 'image' | 'edit' | 'tools' | 'video' | 'model' | 'audio'

interface ActionSpec { id: CustomAction; group: CustomGroup; required: Marker[]; optional: Marker[]; needsImages?: boolean; needsFrames?: boolean; slots?: boolean; note: string }

export const CUSTOM_ACTIONS: ActionSpec[] = [
  { id: 'generate', group: 'image', required: ['prompt', 'size'], optional: ['count', 'unet', 'image', 'image2', 'base', 'strength'], note: 'Text to image. Each workflow shows up as its own model in the image generator, named after its file. @image and @image2 receive the first two reference images; a workflow with @image needs a reference to run, and @image2 gets the first one when only one is given. @base receives the base image and @strength its strength from 0.1 to 1 (for example a denoise input). A base image given to a workflow with no @base is an error. Transparent output is added by ComfyArt after @save, so @save needs an images input. LoRAs picked under Advanced need @unet.' },
  { id: 'edit', group: 'edit', required: ['image', 'prompt'], optional: [], note: 'Instruction edit: quick edit, edit text, compose and mockup blending. @prompt receives the edit instruction.' },
  { id: 'style', group: 'edit', required: ['image', 'prompt'], optional: ['image2'], note: 'Style transfer. @image2 is the style reference; without one ComfyArt passes the source image again. A reference given to a workflow with no @image2 is an error.' },
  { id: 'inpaint', group: 'edit', required: ['image', 'prompt'], optional: [], needsImages: true, note: 'Edit a region. @image receives the cropped region; ComfyArt pastes the result back into the full image, so @save needs an images input.' },
  { id: 'expand', group: 'edit', required: ['image', 'mask', 'prompt'], optional: [], note: 'Outpaint. ComfyArt pads the image itself: @image receives the padded image and @mask the new area (white = fill).' },
  { id: 'angles', group: 'edit', required: ['image', 'prompt'], optional: [], note: '@prompt receives a camera description such as "<qma> front-right quarter view eye-level shot medium shot".' },
  { id: 'upscale', group: 'tools', required: ['image'], optional: [], needsImages: true, note: 'ComfyArt resizes the result to the factor the user picked, so @save needs an images input.' },
  { id: 'creativeUpscale', group: 'tools', required: ['image', 'prompt'], optional: ['strength'], needsImages: true, note: 'Upscale with added detail. @image receives the source at its own size, @prompt the detail description and @strength the amount of change from 0 to 1. ComfyArt resizes the result to the factor the user picked, so @save needs an images input.' },
  { id: 'cutout', group: 'tools', required: ['image'], optional: [], note: 'Background removal. The result should keep an alpha channel.' },
  { id: 'vectorize', group: 'tools', required: ['image'], optional: [], note: 'AI vectorize. The result must be an SVG file, e.g. from Save SVG.' },
  { id: 'erase', group: 'tools', required: ['image', 'mask'], optional: [], note: 'Object removal, also used to fill the background behind edited elements, split layers and moved objects. For move object ComfyArt grows the mask and pastes the object at its new place, so @save needs an images input there. @mask is the area to remove (white = remove).' },
  { id: 'layers', group: 'tools', required: ['image'], optional: ['prompt', 'count'], note: '@count receives the number of layers. The result is several RGBA images.' },
  { id: 'video', group: 'video', required: ['prompt', 'size'], optional: ['image', 'last', 'seconds'], note: 'Each workflow shows up as its own model in the video generator and runs its first/last frame mode and the storyboard. A first or last frame given to a workflow without @image / @last is an error. In a storyboard each scene runs the workflow once and the clips are joined, so @save needs a video input. With @image, each scene starts from the last frame of the one before and the first scene needs a first frame; without @image the scenes are independent.' },
  { id: 'animate', group: 'video', required: ['image', 'prompt'], optional: ['size', 'seconds', 'last'], note: 'Animate an image into a short clip. With loop on, @last receives the source image again so the clip ends where it starts.' },
  { id: 'refVideo', group: 'video', required: ['prompt'], optional: ['image', 'image2', 'image3', 'image4', 'image5', 'image6', 'image7', 'image8', 'image9', 'video', 'video2', 'video3', 'audio', 'audio2', 'audio3', 'size', 'seconds'], slots: true, note: 'Reference to video. Each workflow shows up as its own model in the video generator for reference-to-video mode. Takes up to nine images (@image, @image2 ... @image9), three videos (@video, @video2, @video3) and three audios (@audio, @audio2, @audio3), filled in the order the user added them; @prompt receives the text as written. The workflow decides how many references the user can add. A marker left without a reference is removed from the graph together with its links and every node that only depends on it, so connect all loaders as if every slot were filled. A reference with no marker is an error.' },
  { id: 'motion', group: 'video', required: ['image', 'video', 'prompt'], optional: ['size', 'seconds'], note: 'Motion control. Each workflow shows up as its own model in the video generator for motion control mode. @image receives the character and @video the motion video.' },
  { id: 'lipsync', group: 'video', required: ['image', 'audio', 'prompt'], optional: ['size', 'seconds'], note: 'Lip sync. Each workflow shows up as its own model in the video generator for lip sync mode. @image receives the portrait and @audio the speech. @seconds receives the length of the audio.' },
  { id: 'extend', group: 'video', required: ['video', 'prompt'], optional: ['seconds'], note: 'Extend a video. @video receives the source and @seconds the length to add. The result is placed as a new video, so it should hold the original plus the new part.' },
  { id: 'videoUpscale', group: 'video', required: ['video'], optional: [], needsFrames: true, note: 'ComfyArt resizes the result to the size the user picked, so @save needs a video or images input.' },
  { id: 'videoCutout', group: 'video', required: ['video'], optional: [], note: 'Video background removal.' },
  { id: 'model3d', group: 'model', required: ['image'], optional: [], note: 'Image to 3D. Each workflow shows up as its own model in the image toolbar\'s 3D menu. The result must be a GLB file, e.g. from SaveGLB.' },
  { id: 'views', group: 'model', required: ['front'], optional: ['left', 'back', 'right'], note: 'Multi-view to 3D. The workflow picked for it replaces the built-in model. The selected images go to @front, @left, @back and @right in that order. The number of selected images must match the markers. The result must be a GLB file.' },
  { id: 'music', group: 'audio', required: ['prompt'], optional: ['lyrics', 'seconds'], note: 'Text to music. Each workflow shows up as its own model in the audio dialog. @prompt receives the style. Empty lyrics are sent as [instrumental]; lyrics given to a workflow with no @lyrics are an error. Without @seconds the workflow keeps its own length. When several nodes need the same text or length (YuE2 ABC and music nodes, ACE-Step encoder and latent), link them to one String or Float node and mark that node.' },
  { id: 'speech', group: 'audio', required: ['prompt'], optional: [], note: 'Voiceover. Each workflow shows up as its own voice in the audio dialog, next to the built-in voices. @prompt receives the text to read. The workflow picks its own voice, so the voice setting is not passed.' },
  { id: 'clone', group: 'audio', required: ['audio', 'prompt'], optional: [], note: 'Voice clone. @audio receives the selected recording and @prompt the text to read.' },
  { id: 'sfx', group: 'audio', required: ['prompt'], optional: ['seconds'], note: 'Sound effect. The workflow picked for it replaces the built-in model. @prompt receives the description. Without @seconds the workflow keeps its own length.' },
]

export const PICKED_ACTIONS: CustomAction[] = ['generate', 'video', 'refVideo', 'motion', 'lipsync', 'model3d', 'music', 'speech']
export const WORKFLOW_DIR = 'comfyart/workflows'
export const WORKFLOW_CONFIG = 'comfyart/workflow-config.json'

export const workflowFile = (name: string) => name.replace(/[\\/:*?"<>|]/g, '_').replace(/(\.api)?\.json$/i, '') + '.json'

export const MARKERS: { id: Marker; fill: string }[] = [
  { id: 'image', fill: 'Load Image (LoadImage or LoadImageMask): the input image' },
  { id: 'image2', fill: 'Load Image: a second image' },
  ...[3, 4, 5, 6, 7, 8, 9].map((n) => ({ id: `image${n}` as Marker, fill: `Load Image: reference image ${n} (reference to video)` })),
  { id: 'base', fill: 'Load Image: the base image of an image-to-image run' },
  { id: 'front', fill: 'Load Image: the front view of an object' },
  { id: 'left', fill: 'Load Image: the left view of an object' },
  { id: 'back', fill: 'Load Image: the back view of an object' },
  { id: 'right', fill: 'Load Image: the right view of an object' },
  { id: 'mask', fill: 'LoadImageMask (channel is set to alpha) or LoadImage (use its MASK output): white = area to change' },
  { id: 'last', fill: 'Load Image: the last frame of a video' },
  { id: 'video', fill: 'Load Video: the input video' },
  { id: 'video2', fill: 'Load Video: reference video 2 (reference to video)' },
  { id: 'video3', fill: 'Load Video: reference video 3 (reference to video)' },
  { id: 'audio', fill: 'Load Audio: the input recording' },
  { id: 'audio2', fill: 'Load Audio: reference audio 2 (reference to video)' },
  { id: 'audio3', fill: 'Load Audio: reference audio 3 (reference to video)' },
  { id: 'prompt', fill: 'a node holding the text as a widget, e.g. CLIPTextEncode (text), TextEncodeQwenImageEdit (prompt), String (Multiline) (value)' },
  { id: 'lyrics', fill: 'a node holding the lyrics as a widget, e.g. YuE2GenerateMusic or MiniMaxMusic3TextEncode (lyrics), String (Multiline) (value)' },
  { id: 'size', fill: 'a node with width and height widgets, e.g. EmptyLatentImage; its batch_size also gets the image count when there is no @count' },
  { id: 'width', fill: 'an Int node or any node with a width widget' },
  { id: 'height', fill: 'an Int node or any node with a height widget' },
  { id: 'count', fill: 'an Int node or a node with batch_size / amount: how many results' },
  { id: 'seconds', fill: 'an Int or Float node or a node with seconds / duration / max_duration: video or audio length in seconds (not frames)' },
  { id: 'strength', fill: 'a Float node or a node with denoise / strength: how much the base image changes, from 0.1 to 1' },
  { id: 'unet', fill: 'the node whose first output is the MODEL, e.g. Load Diffusion Model or Load Checkpoint: LoRAs picked under Advanced are chained after it' },
  { id: 'save', fill: 'the output node (Save Image, Save Video, Preview Image...). Needed only when the workflow has more than one end node' },
]

const LOADERS = ['LoadImage', 'LoadImageMask']
export const SLOT_MARKERS: Record<RefKind, SlotMarker[]> = {
  image: ['image', 'image2', 'image3', 'image4', 'image5', 'image6', 'image7', 'image8', 'image9'],
  video: ['video', 'video2', 'video3'],
  audio: ['audio', 'audio2', 'audio3'],
}
const IMAGE_MARKERS: Marker[] = [...SLOT_MARKERS.image, 'base', 'front', 'left', 'back', 'right', 'mask', 'last']
const TEXT_KEYS = ['text', 'prompt', 'value', 'string', 'tags', 'caption', 'style', 'target_text']
const LYRICS_KEYS = ['lyrics', 'value', 'text', 'string']
const NUMBER_KEYS: Partial<Record<Marker, string[]>> = {
  width: ['value', 'width'], height: ['value', 'height'], count: ['value', 'batch_size', 'amount'], seconds: ['value', 'seconds', 'duration', 'max_duration'], strength: ['value', 'denoise', 'strength'],
}
export const NO_LYRICS = '[instrumental]'

export type Markers = Partial<Record<Marker, string>>

export const specOf = (action: CustomAction) => CUSTOM_ACTIONS.find((a) => a.id === action)!
const label = (graph: PromptGraph, id: string) => `${id} (${graph[id].class_type})`

export function parseApiWorkflow(text: string): PromptGraph {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(t('customWorkflows.notJson'))
  }
  return asApiWorkflow(data)
}

export function asApiWorkflow(data: unknown): PromptGraph {
  if (!data || typeof data !== 'object' || Array.isArray(data) || 'nodes' in data) throw new Error(t('customWorkflows.notApiFormat'))
  const nodes = Object.values(data as Record<string, unknown>)
  if (!nodes.length || !nodes.every((n) => n && typeof n === 'object' && 'class_type' in n && 'inputs' in n)) throw new Error(t('customWorkflows.notApiFormat'))
  return data as PromptGraph
}

export function findMarkers(graph: PromptGraph): Markers {
  const found: Markers = {}
  for (const [id, node] of Object.entries(graph) as [string, PromptGraph[string]][]) {
    for (const tag of titleTags(node)) {
      const marker = MARKERS.find((m) => tag === `@${m.id}`)?.id
      if (marker && !found[marker]) found[marker] = id
    }
  }
  return found
}

function sinkOf(graph: PromptGraph): string | null {
  const used = new Set<string>()
  for (const node of Object.values(graph)) for (const v of Object.values(node.inputs)) if (Array.isArray(v) && typeof v[0] === 'string') used.add(v[0])
  const sinks = Object.keys(graph).filter((id) => !used.has(id))
  return sinks.length === 1 ? sinks[0] : null
}

export const outputOf = (graph: PromptGraph, markers: Markers) => markers.save ?? sinkOf(graph)

function textKey(node: PromptGraph[string], names = TEXT_KEYS): string | null {
  const keys = Object.keys(node.inputs).filter((k) => typeof node.inputs[k] === 'string')
  return names.find((k) => keys.includes(k)) ?? (keys.length === 1 ? keys[0] : null)
}

export const textKeyOf = (node: PromptGraph[string], marker: Marker) => textKey(node, marker === 'lyrics' ? LYRICS_KEYS : TEXT_KEYS)

function numberKey(node: PromptGraph[string], marker: Marker): string | null {
  const keys = Object.keys(node.inputs).filter((k) => typeof node.inputs[k] === 'number')
  return (NUMBER_KEYS[marker] ?? []).find((k) => keys.includes(k)) ?? null
}

function fillProblem(graph: PromptGraph, id: string, marker: Marker): string | null {
  const node = graph[id]
  if (IMAGE_MARKERS.includes(marker)) return LOADERS.includes(node.class_type) ? null : t('customWorkflows.needsLoader', `@${marker}`, label(graph, id))
  if (marker.startsWith('video')) return node.class_type === 'LoadVideo' ? null : t('customWorkflows.needsVideoLoader', `@${marker}`, label(graph, id))
  if (marker.startsWith('audio')) return node.class_type === 'LoadAudio' ? null : t('customWorkflows.needsAudioLoader', `@${marker}`, label(graph, id))
  if (marker === 'prompt') return textKey(node) ? null : t('customWorkflows.noTextWidget', label(graph, id))
  if (marker === 'lyrics') return textKey(node, LYRICS_KEYS) ? null : t('customWorkflows.noTextWidget', label(graph, id))
  if (marker === 'size') return ['width', 'height'].every((k) => typeof node.inputs[k] === 'number') ? null : t('customWorkflows.noSizeWidgets', label(graph, id))
  if (marker === 'save' || marker === 'unet') return null
  return numberKey(node, marker) ? null : t('customWorkflows.noNumberWidget', `@${marker}`, label(graph, id))
}

function outputProblem(graph: PromptGraph, id: string, { needsImages, needsFrames }: ActionSpec): string | null {
  const { images, video } = graph[id].inputs
  if (needsImages && !Array.isArray(images)) return t('customWorkflows.outputNeedsImages', label(graph, id))
  if (needsFrames && !Array.isArray(images) && !Array.isArray(video)) return t('customWorkflows.outputNeedsFrames', label(graph, id))
  return null
}

export const candidatesFor = (graph: PromptGraph, action: CustomAction, marker: Marker) =>
  Object.keys(graph).filter((id) => !fillProblem(graph, id, marker) && (marker !== 'save' || !outputProblem(graph, id, specOf(action))))

export const requiredMarkers = (graph: PromptGraph, action: CustomAction): Marker[] => (sinkOf(graph) ? specOf(action).required : [...specOf(action).required, 'save'])

export function missingMarkers(graph: PromptGraph, action: CustomAction): Marker[] {
  const markers = findMarkers(graph)
  return requiredMarkers(graph, action).filter((m) => !markers[m] && !(m === 'size' && markers.width && markers.height))
}

export interface Check { markers: Markers; errors: string[]; warnings: string[] }

export function checkWorkflow(graph: PromptGraph, action: CustomAction): Check {
  const spec = specOf(action)
  const markers = findMarkers(graph)
  const errors: string[] = []
  const warnings: string[] = []
  const missing = missingMarkers(graph, action).filter((m) => m !== 'save')
  if (missing.length) errors.push(t('customWorkflows.missingMarkers', missing.map((m) => (m === 'size' ? t('customWorkflows.sizeMarkers') : `@${m}`)).join(', ')))
  const titles = new Map<string, string[]>()
  for (const [id, node] of Object.entries(graph) as [string, PromptGraph[string]][]) {
    for (const tag of titleTags(node)) titles.set(tag, [...(titles.get(tag) ?? []), id])
  }
  const usable: Marker[] = [...spec.required, ...spec.optional, 'save', ...(spec.required.includes('size') || spec.optional.includes('size') ? ['width', 'height'] as Marker[] : [])]
  for (const [title, ids] of titles) {
    const marker = MARKERS.find((m) => `@${m.id}` === title)?.id
    if (ids.length > 1) errors.push(t('customWorkflows.duplicateMarker', title, ids.join(', ')))
    if (!marker) warnings.push(t('customWorkflows.unknownMarker', title, ids[0]))
    else if (!usable.includes(marker)) warnings.push(t('customWorkflows.unusedMarker', title, t(`customWorkflows.action.${action}`)))
  }
  for (const [marker, id] of Object.entries(markers) as [Marker, string][]) {
    if (!usable.includes(marker)) continue
    const problem = fillProblem(graph, id, marker)
    if (problem) errors.push(problem)
  }
  const out = outputOf(graph, markers)
  if (!out) errors.push(t('customWorkflows.noOutput'))
  else {
    const problem = outputProblem(graph, out, spec)
    if (problem) errors.push(problem)
  }
  return { markers, errors, warnings }
}

export interface CustomValues extends Partial<Record<SlotMarker, string>> { base?: string; front?: string; left?: string; back?: string; right?: string; strength?: number; mask?: string; last?: string; prompt?: string; lyrics?: string; width?: number; height?: number; count?: number; seconds?: number }

export function fillWorkflow(graph: PromptGraph, markers: Markers, values: CustomValues) {
  for (const [marker, id] of Object.entries(markers) as [Marker, string][]) {
    const value = marker === 'size' || marker === 'save' || marker === 'unet' ? undefined : values[marker]
    if (value === undefined) continue
    const node = graph[id]
    if (IMAGE_MARKERS.includes(marker)) {
      node.inputs.image = value
      if (node.class_type === 'LoadImageMask') node.inputs.channel = 'alpha'
    } else if (marker.startsWith('video')) node.inputs.file = value
    else if (marker.startsWith('audio')) node.inputs.audio = value
    else if (marker === 'lyrics') node.inputs[textKey(node, LYRICS_KEYS)!] = value || NO_LYRICS
    else node.inputs[marker === 'prompt' ? textKey(node)! : numberKey(node, marker)!] = value
  }
  if (markers.size && values.width && values.height) {
    const size = graph[markers.size].inputs
    Object.assign(size, { width: values.width, height: values.height })
    if (values.count && typeof size.batch_size === 'number' && !markers.count) size.batch_size = values.count
  }
  for (const node of Object.values(graph)) {
    for (const k of ['seed', 'noise_seed']) if (typeof node.inputs[k] === 'number') node.inputs[k] = Math.floor(Math.random() * 2 ** 31)
  }
}

const linksOf = (node: PromptGraph[string]) => Object.entries(node.inputs).filter((e): e is [string, [string, number]] => Array.isArray(e[1]) && typeof e[1][0] === 'string')

export function dropEmptySlots(graph: PromptGraph, markers: Markers, values: CustomValues) {
  const gone = new Set(Object.values(SLOT_MARKERS).flat().filter((m) => markers[m] && !values[m]).map((m) => markers[m]!))
  const root = outputOf(graph, markers)
  for (let grew = gone.size > 0; grew;) {
    grew = false
    for (const [id, node] of Object.entries(graph)) {
      const links = linksOf(node)
      if (id !== root && !gone.has(id) && links.length && links.every(([, [from]]) => gone.has(from))) {
        gone.add(id)
        grew = true
      }
    }
  }
  for (const id of gone) delete graph[id]
  for (const node of Object.values(graph)) for (const [k, [from]] of linksOf(node)) if (gone.has(from)) delete node.inputs[k]
}

export function rulesText(): string {
  const markers = MARKERS.map((m) => `- @${m.id}: ${m.fill}`).join('\n')
  const actions = CUSTOM_ACTIONS.map((a) => `- ${a.id}: needs ${a.required.map((m) => `@${m}`).join(', ')}${a.optional.length ? `; optional ${a.optional.map((m) => `@${m}`).join(', ')}` : ''}. ${a.note}`).join('\n')
  return [
    'Connect a user\'s own ComfyUI workflow to a ComfyArt feature. ComfyArt finds the nodes to fill by their title (_meta.title in API format), so the job is to title the right nodes and install the workflow.',
    'Steps:\n1. The workflow must be API format (File > Export (API) in ComfyUI): an object of node id -> {class_type, inputs, _meta}. A UI-format file (with "nodes" and "links") cannot be used; ask the user to export it as API.\n2. Pick the feature (action) and set _meta.title of the nodes listed for it below. Titles are case-insensitive. Each marker goes on exactly one node; a node that receives several values carries several markers separated by spaces, e.g. "@prompt @size". Other words in the title are ignored, so "Positive @prompt" works. Only change _meta.title and, when a value has no node to receive it, add the smallest node that can (for example a PrimitiveInt for @seconds feeding a frame-count input through a math node). Do not change the user\'s models or settings.\n3. Call custom_workflow with action check, the workflow and the feature; fix every error it reports.\n4. Call custom_workflow with action install, a short name, the workflow and the feature. It saves the file to comfyart/workflows/<feature>/ in the ComfyUI user folder.\n5. Tell the user where it shows up. Text to image, video, reference to video, motion control, lip sync, image to 3D and music list every uploaded workflow as its own model (voiceover as its own voice), named after the file; install returns that id, which the model (or voice) argument of the generate tools accepts. Every other feature runs one picked workflow instead of the built-in one: install picks the new file for its feature, and custom_workflow with action assign, the feature and a file picks another one (file "" goes back to built in). The user picks and removes workflows in the Custom workflows panel; removing the picked file sends the feature back to built in.',
    `Markers (the node title is @ plus the name):\n${markers}`,
    `Features:\n${actions}`,
    'ComfyArt randomizes every seed and noise_seed input on each run and maps model file names to the subfolder they are in, so seeds and model paths need no marker. The workflows ComfyArt ships (custom_nodes/ComfyArt/workflows/*.api.json) carry the same titles and are good examples; other @ names in them (besides @unet) are internal and ignored for custom workflows.',
  ].join('\n\n')
}
