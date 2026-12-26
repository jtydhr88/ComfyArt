import { useEffect, useRef, useState } from 'react'
import { useEditor, useValue, type TLVideoShape } from 'tldraw'

import { filmAction, type Film } from '../actionkit/film'
import { isMediaKind } from '../actionkit/io'
import { isFormInput, ParamsForm } from '../actionkit/ParamsForm'
import { filmFrame, latest, type FilmFrame } from '../actionkit/preview'
import type { ActionValues } from '../actionkit/types'
import { valueFor } from '../actionkit/values'
import { api, cloudMode } from '../comfy'
import { saveAction } from '../customActions'
import { editFilm, filmOf } from '../film'
import { instancesAtom } from '../instances'
import { errorText } from '../jobs'
import { previewedAtom } from '../shapes/VideoShape'
import { annotatedSrc } from '../workflows'
import { t } from '../i18n'
import { ACTION_UI } from './ActionControls'
import { MediaPick } from './ActionPick'
import { actionsOpenAtom } from './ActionsDialog'
import { actionPickAtom, filmDraftAtom, sourceName } from './actionState'
import { useEscape } from './escape'
import { Icons } from './icons'
import { FilmRunOn } from './MotionPills'
import { useElementSize, useOnlySelected, useSelectionRect, type ScreenRect } from './selection'

const GAP = 12
const EDGE = 8
const FOOT = 112
const PREVIEW_SIDE = 960

function Panel({ shape, film, values, rect, onError }: { shape: TLVideoShape; film: Film; values: ActionValues; rect: ScreenRect; onError: (msg: string) => void }) {
  const editor = useEditor()
  const panel = useRef<HTMLDivElement>(null)
  const size = useElementSize(panel, { w: 320, h: 320 })
  const draw = useRef(latest((next: Film, second?: number) => filmFrame(api, next, second, PREVIEW_SIDE)))
  const [at, setAt] = useState(film.poster)
  const [frame, setFrame] = useState<FilmFrame | null>(null)
  const [problem, setProblem] = useState('')
  const [runOn, setRunOn] = useState<string | null>(null)
  const lan = useValue('film lan', () => !cloudMode() && instancesAtom.get().some((i) => i.enabled), [])
  const setValues = (next: ActionValues) => filmDraftAtom.set({ source: shape.id, values: next })
  const close = () => filmDraftAtom.set(null)
  useEscape(true, close)
  useEffect(() => () => { previewedAtom.set(null) }, [])

  useEffect(() => {
    let alive = true
    draw.current({ ...film, values }, at).then(
      (next) => { if (alive && next) { setFrame(next); setProblem('') } },
      (e) => { if (alive) setProblem(errorText(e)) },
    )
    return () => { alive = false }
  }, [values, at])

  const fields = film.io.inputs.filter(isFormInput)
  const files = film.io.inputs.filter((it) => isMediaKind(it.kind))
  const changed = film.io.inputs.some((it) => valueFor(it, values) !== valueFor(it, film.values))
  const name = sourceName(editor, shape)
  const submit = () => {
    close()
    editFilm(editor, shape, { ...film, values }, t('motion.changed', name), onError, runOn ?? undefined)
  }
  const save = () => {
    saveAction(filmAction({ ...film, values }, name)).then(() => { close(); actionsOpenAtom.set(true) }, (e) => onError(errorText(e)))
  }

  const host = editor.getContainer().getBoundingClientRect()
  const left = rect.r + GAP + size.w > host.width - EDGE ? Math.max(EDGE, rect.l - size.w - GAP) : rect.r + GAP
  const top = Math.min(Math.max(rect.t, EDGE), Math.max(EDGE, host.height - size.h - FOOT))
  return (
    <>
      {frame && <img className="ca-adjust__preview" src={`/api${frame.path}`} alt="" onLoad={() => previewedAtom.set(shape.id)} style={{ left: rect.l, top: rect.t, width: rect.r - rect.l, height: rect.b - rect.t }} />}
      <div ref={panel} className="ca-panel ca-action ca-film" style={{ left, top, maxHeight: host.height - EDGE - FOOT }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
        <div className="ca-panel__head">
          <span>{t('motion.edit')}</span>
          <button type="button" className="ca-panel__icon" title={t('motion.saveAction')} onClick={save}>{Icons.bolt}</button>
        </div>
        {files.length > 0 && (
          <div className="ca-gen__refs">
            {files.map((it) => {
              const file = valueFor(it, values)
              return <MediaPick key={it.key} host={shape.id} input={it} src={file ? annotatedSrc(String(file)) : undefined} swaps onError={onError} />
            })}
          </div>
        )}
        {fields.length > 0 && <ParamsForm io={film.io} values={values} onChange={setValues} t={t} ui={ACTION_UI} />}
        {!film.io.inputs.length && <div className="ca-chat__hint">{t('motion.noFields')}</div>}
        {frame && (
          <label className="ca-panel__row">
            <span>{t('motion.time')}</span>
            <input type="range" min={0} max={frame.duration} step={0.1} value={at ?? frame.t} onChange={(e) => setAt(Number(e.target.value))} />
            <span className="ca-panel__val">{(at ?? frame.t).toFixed(1)}s</span>
          </label>
        )}
        {problem && <div className="ca-workflows__warn">{problem}</div>}
        {lan && <FilmRunOn runOn={runOn} onPick={setRunOn} />}
        <div className="ca-panel__foot">
          <button type="button" className="ca-panel__secondary" onClick={close}>{t('common.cancel')}</button>
          <button type="button" className="ca-panel__primary" disabled={!changed || !!problem} onClick={submit}>{t('common.generate')}</button>
        </div>
      </div>
    </>
  )
}

export function FilmPanel({ onError }: { onError: (msg: string) => void }) {
  const draft = useValue(filmDraftAtom)
  const pick = useValue(actionPickAtom)
  const shape = useOnlySelected<TLVideoShape>('video')
  const rect = useSelectionRect()
  const film = filmOf(shape)
  useEffect(() => {
    if (draft && !pick && shape?.id !== draft.source) filmDraftAtom.set(null)
  }, [draft, pick, shape?.id])
  if (!draft || pick || shape?.id !== draft.source || !film || !rect) return null
  return <Panel key={draft.source} shape={shape} film={film} values={draft.values} rect={rect} onError={onError} />
}
