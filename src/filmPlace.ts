import { createShapeId, type Editor, type TLShape, type TLShapeId } from 'tldraw'

import { filmChanges, filmFrom, filmPrompt, filmValues, type Film, type FilmChange, type FilmPayload, type FilmValue } from './actionkit/film'
import { fullLabel } from './actionkit/io'
import { valueFor } from './actionkit/values'
import { placeInChatFrame } from './chatFrame'
import { uploadImage, type ImageRef } from './comfy'
import { DELIVERY, filmOf, putCard, renderFilm } from './film'
import { newestVersion } from './filmVersions'
import { follow } from './follow'
import { freeSpot, jobOf, spawnHolder, toMedia, type ErrorSink } from './jobs'
import { filmNodesAtom } from './models'
import { GENERATOR } from './shapes/GeneratorShape'
import { videoSize } from './videoGraphs'

const shapes = (editor: Editor) => editor.store.query.records('shape').get()
const same = (a: Film, b: Film) => JSON.stringify([a.film, a.workflow, a.values]) === JSON.stringify([b.film, b.workflow, b.values])

function placeholderOf(editor: Editor, chat: string, message: string, known: boolean): TLShape | undefined {
  const waiting = shapes(editor).filter((s) => s.type === GENERATOR && !jobOf(s) && (s.meta.asked as { chat: string } | undefined)?.chat === chat)
  return waiting.find((s) => (s.meta.asked as { message: string }).message === message) ?? (known ? undefined : waiting[0])
}

function holderFor(editor: Editor, from: TLShape | undefined, chat: string, size: [number, number]): TLShapeId {
  if (from) return spawnHolder(editor, from, size)
  const id = createShapeId()
  const [w, h] = size
  const [x, y] = freeSpot(editor, w, h)
  editor.createShape({ id, type: GENERATOR, x, y, props: { w, h } })
  if (chat) placeInChatFrame(editor, id, chat)
  else follow(editor, [id])
  return id
}

const told = (changes: FilmChange[]) => Object.fromEntries(changes.map((c) => [c.label, c.value]))

export async function placeFilm(editor: Editor, args: Record<string, any>, onError: ErrorSink, chat: string) {
  const payload = args.film as FilmPayload & { video: ImageRef | null; width: number; height: number }
  const film = filmFrom(payload)
  const cards = shapes(editor).filter((s) => filmOf(s)?.film === film.film)
  const attached = ((args.attached ?? []) as TLShapeId[]).map((id) => editor.getShape(id)).filter((s): s is TLShape => !!filmOf(s))
  const note = { film: film.film, name: film.title }
  const there = cards.find((s) => same(filmOf(s)!, film))
  if (there) return { ...note, shape: there.id, placed: 'this version is on the canvas already' }
  const running = shapes(editor).find((s) => jobOf(s)?.placer === 'film' && same((jobOf(s)!.extra as unknown as { film: Film }).film, film))
  if (running) return { ...note, ids: [running.id], placed: 'this version is rendering already', next: 'call wait_generation with ids' }

  const media = payload.video ? await toMedia(payload.video, 'video') : null
  const latest = cards.filter((s) => !filmChanges(filmOf(s)!).length).sort((a, b) => Number(b.meta.filmAt) - Number(a.meta.filmAt))[0]
  const from = attached.filter((s) => cards.includes(s)).at(-1) ?? attached.at(-1) ?? latest
  const placeholder = placeholderOf(editor, chat, String(args.message ?? ''), !!from)
  const w = from ? (from.props as { w: number }).w : videoSize(payload.width / payload.height)[0]
  const id = placeholder?.id ?? holderFor(editor, from, chat, [w, w * payload.height / payload.width])
  const holder = editor.getShape(id)!
  editor.updateShape({ id, type: GENERATOR, meta: { ...holder.meta, asked: null, temp: true, quiet: true } })
  const placed = placeholder ? 'in the place the user drew for it' : from ? `a new card beside ${from.id}, which stays as it is` : 'a new card'
  if (!media) {
    void renderFilm(editor, id, film, film.title, onError)
    return { ...note, ids: [id], placed, next: 'the card renders this version once: call wait_generation with ids' }
  }
  return { ...note, shape: putCard(editor, editor.getShape(id)!, media, film, film.title), url: media.src, placed }
}

export function readFilm(editor: Editor, name: string): { values: FilmValue[] | null } {
  const shown = newestVersion(shapes(editor), name)
  return { values: shown && filmValues(shown.film) }
}

export function describeFilm(shape: TLShape) {
  const film = filmOf(shape)
  if (!film) return {}
  const changed = filmChanges(film)
  return { film: { ...(film.film ? { name: film.film } : {}), ...(changed.length ? { set_by_the_user: told(changed) } : {}) } }
}

const differs = (film: Film, newest: Film) => Object.fromEntries(film.io.inputs.flatMap((it) => {
  const now = newest.io.inputs.find((x) => x.node === it.node && x.input === it.input)
  const value = valueFor(it, film.values)
  return now && valueFor(now, newest.values) !== value ? [[fullLabel(it), value]] : []
}))

export async function filmNote(editor: Editor, shape: TLShape, n: number): Promise<string> {
  const film = filmOf(shape)
  if (!film) return ''
  if (filmNodesAtom.get() === false) return `[Attached video ${n} is a film made with code. To change it, call make_film.]`
  const ref = await uploadImage(new Blob([JSON.stringify(filmPrompt(film))], { type: 'application/json' }), `film-${shape.id.replace(/\W+/g, '-')}.json`)
  const file = `input:${ref.subfolder}/${ref.filename}`
  const changed = filmChanges(film)
  const newest = newestVersion(shapes(editor), film.film)
  const other = film.film && newest && newest.shape.id !== shape.id ? differs(film, newest.film) : {}
  return [
    `[Attached video ${n} is a film made with the c2v_ tools${film.film ? `: film ${JSON.stringify(film.film)}` : ''}. Its workflow as the card shows it is ${file}.`,
    changed.length ? ` The user set these on the card: ${JSON.stringify(told(changed))}.` : '',
    Object.keys(other).length ? ` It is an earlier version that can still be selected from before: the c2v_ tools work on the newest card (${newest!.shape.id}), and so does the request. This card has other values, ${JSON.stringify(other)}: they go into the film only when the user's words ask for this card or an earlier version.` : '',
    film.film ? ` To change it, edit film ${JSON.stringify(film.film)}; when c2v_film does not list it, write a film from src ${JSON.stringify(file)}.` : ` To change it, write a film from src ${JSON.stringify(file)}.`,
    ` ${DELIVERY} puts the new version beside this card, which stays as it is.]`,
  ].join('')
}
