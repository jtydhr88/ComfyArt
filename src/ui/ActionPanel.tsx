import { useEffect, useRef } from 'react'
import { useEditor, useValue } from 'tldraw'

import { isMediaKind, primaryInput, promptInput } from '../actionkit/io'
import { ParamsForm } from '../actionkit/ParamsForm'
import { drawStrokes, maskFile } from '../actions'
import { runAction } from '../actionRun'
import { actionById, rememberValues } from '../customActions'
import { errorText, fileSrc, mediaAsset } from '../jobs'
import { t } from '../i18n'
import { ACTION_UI } from './ActionControls'
import { MediaPick } from './ActionPick'
import { actionDraftAtom, actionPickAtom, draftMaskKey, sourceName } from './actionState'
import { useEscape } from './escape'
import { Icons } from './icons'
import { isEnter } from './keys'
import { brushAtom, strokesAtom } from './mode'
import { useElementSize, useSelectionRect } from './selection'

const GAP = 12
const EDGE = 8

export function ActionPanel({ onError }: { onError: (msg: string) => void }) {
  const editor = useEditor()
  const draft = useValue(actionDraftAtom)
  const pick = useValue(actionPickAtom)
  const def = useValue('draft action', () => (draft ? actionById(draft.id) ?? null : null), [draft?.id])
  const source = useValue('draft source', () => (draft ? editor.getShape(draft.source) ?? null : null), [editor, draft?.source])
  const selected = useValue('draft selection', () => editor.getSelectedShapeIds(), [editor])
  const maskKey = useValue('draft mask', () => draftMaskKey(editor), [editor])
  const strokes = useValue(strokesAtom)
  const brush = useValue(brushAtom)
  const rect = useSelectionRect()
  const panel = useRef<HTMLDivElement>(null)
  const size = useElementSize(panel, { w: 300, h: 240 })
  const close = () => actionDraftAtom.set(null)

  useEffect(() => {
    if (draft && !pick && (!def || !source || !selected.includes(draft.source))) close()
  }, [draft, pick, def, source, selected])
  useEscape(!!draft && !pick, close)

  if (!draft || !def || !source || pick || !rect) return null
  const primary = primaryInput(def.io)
  const prompt = promptInput(def.io)
  const extras = def.io.inputs.filter((it) => isMediaKind(it.kind) && it !== primary && it.key !== maskKey)
  const maskInput = maskKey ? def.io.inputs.find((it) => it.key === maskKey) : undefined
  const promptText = prompt ? String(draft.values[prompt.key] ?? prompt.default ?? '') : ''
  const ready = (!prompt?.required || !!promptText.trim())
    && extras.every((it) => !it.required || draft.sources[it.key])
    && (!maskInput?.required || strokes.length > 0)

  const submit = () => {
    const src = fileSrc(editor, source)
    if (!ready || !primary || !src) return
    const values = draft.values
    const sources = { ...draft.sources, [primary.key]: src }
    const asset = mediaAsset(editor, source)
    const painted = maskInput && strokes.length && asset ? strokesAtom.get() : null
    rememberValues(def.id, values)
    close()
    void (async () => {
      if (painted && maskInput && asset) sources[maskInput.key] = await maskFile(asset.props.w, asset.props.h, (ctx) => drawStrokes(ctx, painted, asset.props.w, asset.props.h))
      runAction(editor, def, { values, sources }, onError, { beside: source, name: [sourceName(editor, source), def.name].filter(Boolean).join(' · ') })
    })().catch((e) => onError(errorText(e)))
  }

  const host = editor.getContainer().getBoundingClientRect()
  const left = rect.r + GAP + size.w > host.width - EDGE ? Math.max(EDGE, rect.l - size.w - GAP) : rect.r + GAP
  const top = Math.min(Math.max(rect.t, EDGE), host.height - size.h - EDGE)

  return (
    <div ref={panel} className="ca-panel ca-action" style={{ left, top }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="ca-panel__head">
        <span>{def.name}</span>
        {maskInput && (
          <button type="button" className="ca-panel__icon" title={t('common.undo')} disabled={!strokes.length} onClick={() => strokesAtom.set(strokes.slice(0, -1))}>{Icons.undo}</button>
        )}
      </div>
      {def.description && <div className="ca-chat__hint">{def.description}</div>}
      {maskInput && (
        <>
          <div className="ca-chat__hint">{t('customActions.paintMask', maskInput.label)}</div>
          <label className="ca-panel__row">
            <span>{t('modePanel.brush')}</span>
            <input type="range" min={4} max={160} value={brush} onChange={(e) => brushAtom.set(Number(e.target.value))} />
            <span className="ca-panel__val">{brush}</span>
          </label>
        </>
      )}
      {extras.length > 0 && (
        <div className="ca-gen__refs">
          {extras.map((it) => <MediaPick key={it.key} host={source.id} input={it} src={draft.sources[it.key]} onError={onError} />)}
        </div>
      )}
      {prompt && (
        <textarea
          autoFocus
          className="ca-panel__prompt ca-panel__prompt--boxed"
          value={promptText}
          placeholder={prompt.label}
          onChange={(e) => actionDraftAtom.set({ ...draft, values: { ...draft.values, [prompt.key]: e.target.value } })}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (isEnter(e) && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
      )}
      <ParamsForm io={def.io} values={draft.values} onChange={(values) => actionDraftAtom.set({ ...draft, values })} t={t} ui={ACTION_UI} />
      <div className="ca-panel__foot">
        <button type="button" className="ca-panel__secondary" onClick={close}>{t('common.cancel')}</button>
        <button type="button" className="ca-panel__primary" disabled={!ready} onClick={submit}>{t('common.generate')}</button>
      </div>
    </div>
  )
}
