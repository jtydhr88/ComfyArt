import type { Editor, JsonValue, TLShape, TLShapeId, TLVideoShape } from 'tldraw'

import { filmOutput, filmPrompt, type Film } from './actionkit/film'
import { filmFrame, hasFilmNodes } from './actionkit/preview'
import { sendToAgent } from './agent'
import { api, mediaMeta, missingText, refKind, thumbUrl } from './comfy'
import { createGenerator, nearestRatio, refsOf, refTag } from './generate'
import { VIDEO_RATIOS } from './genOptions'
import { fileSrc, placeMedia, registerPlacer, resultSpots, selectResults, spawnHolder, startJob, type ErrorSink, type GenInfo, type Media } from './jobs'
import { filmNodesAtom, MOTION } from './models'
import { GAP } from './placement'
import { GENERATOR, type GeneratorShape } from './shapes/GeneratorShape'
import { t } from './i18n'

export const FILM_NODE = 'C2V_RenderComposition'
export const DELIVERY = 'c2v_deliver'
export const NO_FILMS = missingText(FILM_NODE, 'ComfyUI-Code2Video')

export async function loadFilms() {
  filmNodesAtom.set(await hasFilmNodes(api))
}

export const filmOf = (shape: TLShape | null | undefined): Film | null => (shape?.type === 'video' ? (shape.meta.film as unknown as Film | undefined) ?? null : null)

const POSTER_PX = 256

export function filmPoster(editor: Editor, src: string | null): string | undefined {
  const film = src && filmOf(editor.store.query.records('shape').get().find((s) => filmOf(s) && fileSrc(editor, s) === src))
  return film ? thumbUrl(src, POSTER_PX, film.poster) : undefined
}

function motionRefs(shape: GeneratorShape) {
  const count: Record<string, number> = {}
  return refsOf(shape).map((src) => {
    const kind = refKind(src)
    count[kind] = (count[kind] ?? 0) + 1
    return { id: '', src, name: refTag(kind, count[kind]), kind }
  })
}

export function putCard(editor: Editor, holder: TLShape, m: Media, film: Film, name: string, seconds?: number): TLShapeId {
  const gen: GenInfo = { tool: t('motion.title'), ...(seconds ? { seconds } : {}) }
  const w = (holder.props as { w: number }).w
  const b = editor.getShapePageBounds(holder)!
  let id: TLShapeId
  editor.run(() => {
    editor.deleteShape(holder.id)
    const [at] = resultSpots(editor, holder, b, [[w, w * m.h / m.w]])
    id = placeMedia(editor, m, name, at.x, at.y, w, at.parentId)
    editor.updateShape({ id, type: 'video', index: holder.index, meta: { gen: gen as unknown as JsonValue, film: film as unknown as JsonValue, filmAt: Date.now() } })
  }, { history: 'ignore' })
  selectResults(editor, holder, [id!])
  return id!
}

export async function shownFilm(film: Film, src: string): Promise<Film> {
  const { seconds } = await mediaMeta(src, 'video')
  const poster = film.poster ?? (await filmFrame(api, film, undefined, POSTER_PX).catch(() => undefined))?.t
  return { ...film, duration: seconds, ...(poster === undefined ? {} : { poster }) }
}

registerPlacer('film', async (editor, holder, [media], job) => {
  const film = await shownFilm((job.extra as unknown as { film: Film }).film, media.src)
  return { srcs: [media.src], shapes: [putCard(editor, holder, media, film, job.name)] }
})

export function renderFilm(editor: Editor, holder: TLShapeId, film: Film, name: string, onError: ErrorSink, runOn?: string) {
  return startJob(editor, holder, (async () => ({ graph: filmPrompt(film), result: filmOutput(film) }))(), {
    name, kind: 'video', placer: 'film', runOn, onCloud: false, extra: { film },
  }, onError)
}

export function editFilm(editor: Editor, shape: TLVideoShape, film: Film, name: string, onError: ErrorSink, runOn?: string) {
  void renderFilm(editor, spawnHolder(editor, shape), film, name, onError, runOn)
}

export async function runMotion(editor: Editor, shape: GeneratorShape) {
  if (filmNodesAtom.get() === false) throw new Error(NO_FILMS)
  const context = `[Make this as a film with the c2v_ tools: ${shape.props.ratio}, ${shape.props.duration} seconds, unless the request says otherwise. ${DELIVERY} puts it in the place the user drew for it on the canvas.]`
  const asked = await sendToAgent(editor, shape.props.prompt, [], null, [], [], context, motionRefs(shape))
  const now = editor.getShape<GeneratorShape>(shape.id)
  if (now) editor.updateShape<GeneratorShape>({ id: now.id, type: GENERATOR, meta: { ...now.meta, asked: { chat: asked.chat_id, message: asked.id } } })
}

export function addMotion(editor: Editor, shape: TLShape, src: string) {
  const b = editor.getShapePageBounds(shape)!
  const id = createGenerator(editor, true, { workflow: MOTION, ratio: nearestRatio(b.w / b.h, VIDEO_RATIOS) }, true, [b.maxX + GAP, b.minY])
  editor.updateShape<GeneratorShape>({ id, type: GENERATOR, meta: { refs: [src] } })
}
