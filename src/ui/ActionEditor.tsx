import { useEffect, useRef, useState } from 'react'

import { checkAction, problemText, readWorkflow } from '../actionkit/check'
import { ExposePanel } from '../actionkit/ExposePanel'
import { unlink } from '../actionkit/link'
import { rebind, retargetInput, retargetOutput, withIo } from '../actionkit/rebind'
import type { ActionDef, ObjectInfo } from '../actionkit/types'
import { objectInfo, placeOf, saveAction } from '../customActions'
import { errorText } from '../jobs'
import { t } from '../i18n'
import { ACTION_UI } from './ActionControls'
import { Icons } from './icons'
import { SourceLine } from './SourceLine'

export function ActionEditor({ initial, isNew, onClose, onError }: { initial: ActionDef; isNew: boolean; onClose: () => void; onError: (msg: string) => void }) {
  const [def, setDef] = useState(initial)
  const [info, setInfo] = useState<ObjectInfo | null>(null)
  const [fileProblem, setFileProblem] = useState('')
  const [saving, setSaving] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    objectInfo().then(setInfo, (e) => onError(errorText(e)))
  }, [])

  const problems = info ? checkAction(def, info) : []
  const blocked = !info || !def.name.trim() || problems.some((p) => p.level === 'error')

  const replace = async (f: File | undefined) => {
    if (!f) return
    const read = readWorkflow(await f.text())
    if ('problem' in read) {
      setFileProblem(problemText(read.problem, t))
      return
    }
    setFileProblem('')
    setDef(rebind(unlink(def), read.graph).def)
  }

  const save = async () => {
    setSaving(true)
    try {
      const description = def.description?.trim()
      const { description: _, ...rest } = def
      await saveAction({ ...rest, name: def.name.trim(), ...(description ? { description } : {}) })
      onClose()
    } catch (e) {
      onError(errorText(e))
      setSaving(false)
    }
  }

  return (
    <div className="ca-rename__body ca-actions__editor">
      <label className="ca-rename__field">
        <span>{t('customActions.name')}</span>
        <input className="ca-panel__input" autoFocus={isNew} value={def.name} onChange={(e) => setDef({ ...def, name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
      </label>
      <label className="ca-rename__field">
        <span>{t('customActions.description')}</span>
        <input className="ca-panel__input" value={def.description ?? ''} placeholder={t('customActions.descriptionHint')} onChange={(e) => setDef({ ...def, description: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
      </label>
      <div className="ca-memory__row">
        <span className="ca-icon">{Icons.bolt}</span>
        <span className="ca-menu__grow ca-chat__hint">{t(`customActions.place.${placeOf(def)}`)}</span>
        {!isNew && <button type="button" className="ca-panel__secondary ca-actions__small" onClick={() => file.current?.click()}>{t('customActions.replaceWorkflow')}</button>}
      </div>
      {def.source && <SourceLine path={def.source.path} onUnlink={() => setDef(unlink(def))} />}
      {fileProblem && <div className="ca-workflows__warn">{fileProblem}</div>}
      {info ? (
        <ExposePanel
          graph={def.workflow}
          objectInfo={info}
          io={def.io}
          nodes={def.nodes}
          onChange={(io) => setDef(withIo(def, io))}
          onRetargetInput={(i, w) => setDef(retargetInput(def, i, w))}
          onRetargetOutput={(i, n) => setDef(retargetOutput(def, i, n))}
          t={t}
          ui={ACTION_UI}
        />
      ) : (
        <div className="ca-side__empty">{t('assetPicker.loading')}</div>
      )}
      {problems.length > 0 && (
        <ul className="ca-actions__problems">
          {problems.map((p, i) => <li key={i} data-level={p.level}>{problemText(p, t)}</li>)}
        </ul>
      )}
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void replace(e.target.files?.[0]).catch((err) => onError(errorText(err))); e.target.value = '' }} />
      <div className="ca-panel__foot">
        <button type="button" className="ca-panel__secondary" onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" className="ca-panel__primary" disabled={blocked || saving} onClick={() => void save()}>{t('customActions.save')}</button>
      </div>
    </div>
  )
}
