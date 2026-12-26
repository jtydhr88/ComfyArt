import { atom, type Editor, type TLShape, type TLShapeId } from 'tldraw'

import { primaryInput } from '../actionkit/io'
import type { ActionDef, ActionValues, MediaKind } from '../actionkit/types'
import { actionStateOf, runAction, type Sources } from '../actionRun'
import { actionById, isQuickRun, lastValues } from '../customActions'
import { fileSrc, mediaAsset, type ErrorSink } from '../jobs'
import { AUDIO, MODEL } from '../shapes/EmbedShapes'
import { GENERATOR } from '../shapes/GeneratorShape'
import { annotated } from '../workflows'
import { strokesAtom } from './mode'

export interface FilmDraft { source: TLShapeId; values: ActionValues }
export interface ActionDraft { id: string; source: TLShapeId; values: ActionValues; sources: Sources }

export const actionDraftAtom = atom<ActionDraft | null>('action draft', null)
export const filmDraftAtom = atom<FilmDraft | null>('film draft', null)
export const actionPickAtom = atom<{ host: TLShapeId; key: string; kind: MediaKind } | null>('action pick', null)

const KINDS: Record<string, MediaKind> = { image: 'image', video: 'video', [AUDIO]: 'audio', [MODEL]: 'model' }

export const shapeKind = (shape: TLShape | undefined): MediaKind | null => (shape ? KINDS[shape.type] ?? null : null)

export function sourceName(editor: Editor, shape: TLShape): string {
  return mediaAsset(editor, shape)?.props.name || (shape.props as { name?: string }).name || ''
}

export function openAction(editor: Editor, def: ActionDef, shape: TLShape, onError: ErrorSink) {
  const primary = primaryInput(def.io)
  const src = fileSrc(editor, shape)
  if (!primary || !src) return
  if (isQuickRun(def)) {
    runAction(editor, def, { values: lastValues(def), sources: { [primary.key]: src } }, onError, { beside: shape, name: [sourceName(editor, shape), def.name].filter(Boolean).join(' · ') })
    return
  }
  strokesAtom.set([])
  actionDraftAtom.set({ id: def.id, source: shape.id, values: lastValues(def), sources: {} })
}

export function fillSource(editor: Editor, host: TLShapeId, key: string, src: string | null) {
  const film = filmDraftAtom.get()
  if (film?.source === host) {
    filmDraftAtom.set({ ...film, values: { ...film.values, [key]: src ? annotated(src) : undefined } })
    return
  }
  const draft = actionDraftAtom.get()
  if (draft?.source === host) {
    const sources = { ...draft.sources }
    if (src) sources[key] = src
    else delete sources[key]
    actionDraftAtom.set({ ...draft, sources })
    return
  }
  const shape = editor.getShape(host)
  if (shape?.type !== GENERATOR) return
  const state = actionStateOf(shape)
  const sources = { ...state.sources }
  if (src) sources[key] = src
  else delete sources[key]
  editor.updateShape({ id: host, type: GENERATOR, meta: { ...shape.meta, action: { ...state, sources } as any } })
}

export function draftMaskKey(editor: Editor): string | null {
  const draft = actionDraftAtom.get()
  if (!draft || actionPickAtom.get() || editor.getShape(draft.source)?.type !== 'image') return null
  return actionById(draft.id)?.io.inputs.find((it) => it.role === 'mask')?.key ?? null
}
