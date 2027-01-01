import { useEffect, useRef, useState } from 'react'
import { atom, useValue } from 'tldraw'

import { checkAction, problemText, readWorkflow } from '../actionkit/check'
import { isStale, relink, unlink } from '../actionkit/link'
import { suggestIo } from '../actionkit/markers'
import { createAction, newActionId } from '../actionkit/rebind'
import type { ActionDef } from '../actionkit/types'
import { actionsAtom, deleteAction, objectInfo, parseAction, placeOf, saveAction } from '../customActions'
import { errorText } from '../jobs'
import { download } from '../psd'
import { hashesAtom, loadSources, sourceGraph } from '../sources'
import { t } from '../i18n'
import { ActionEditor } from './ActionEditor'
import { confirmAtom } from './Confirm'
import { Icons } from './icons'
import { Modal } from './Modal'
import { SourceLine } from './SourceLine'

export const actionsOpenAtom = atom('actions open', false)

const DOCS = 'https://comfyart.org/guides/custom-actions'
const baseName = (name: string) => name.replace(/(\.api)?\.json$/i, '')

export function ActionsDialog({ onError }: { onError: (msg: string) => void }) {
  const open = useValue(actionsOpenAtom)
  const list = useValue(actionsAtom)
  const hashes = useValue(hashesAtom)
  const [editing, setEditing] = useState<{ def: ActionDef; isNew: boolean } | null>(null)
  const [problem, setProblem] = useState('')
  const workflowFile = useRef<HTMLInputElement>(null)
  const importFile = useRef<HTMLInputElement>(null)
  const run = (p: Promise<unknown>) => void p.catch((e) => onError(errorText(e)))

  useEffect(() => {
    if (open) run(loadSources())
  }, [open])

  if (!open) return null
  const close = () => {
    actionsOpenAtom.set(false)
    setEditing(null)
    setProblem('')
  }

  const fromWorkflow = async (f: File | undefined) => {
    if (!f) return
    const read = readWorkflow(await f.text())
    if ('problem' in read) return setProblem(problemText(read.problem, t))
    setProblem('')
    const io = suggestIo(read.graph, await objectInfo())
    setEditing({ def: createAction({ name: baseName(f.name), workflow: read.graph, io }), isNew: true })
  }

  const importAction = async (f: File | undefined) => {
    if (!f) return
    let def: ActionDef
    try {
      def = unlink(parseAction(JSON.parse(await f.text())))
    } catch (e) {
      return setProblem(`${f.name}: ${errorText(e)}`)
    }
    setProblem('')
    if (actionsAtom.get().some((d) => d.id === def.id)) def = { ...def, id: newActionId() }
    if (checkAction(def, await objectInfo()).some((p) => p.level === 'error')) return setEditing({ def, isNew: true })
    await saveAction(def)
  }

  const refresh = async (def: ActionDef, path: string) => {
    const graph = await sourceGraph(path)
    if (!graph) return
    const next = relink(def, graph, hashes[path])
    const settled = !next.unmatched.length && !next.unmatchedOutputs.length && !checkAction(next.def, await objectInfo()).some((p) => p.level === 'error')
    if (settled) await saveAction(next.def)
    else setEditing({ def: next.def, isNew: false })
  }

  const remove = (def: ActionDef) => confirmAtom.set({
    danger: true,
    title: t('customActions.deleteTitle'),
    desc: t('customActions.deleteDesc', def.name),
    ok: t('common.delete'),
    run: () => run(deleteAction(def.id)),
  })

  const exportAction = (def: ActionDef) => download(new Blob([JSON.stringify(def, null, 2)], { type: 'application/json' }), `${def.name.replace(/[\\/:*?"<>|]/g, '_')}.json`)

  return (
    <Modal title={editing ? (editing.isNew ? t('customActions.newAction') : editing.def.name) : t('customActions.title')} className="ca-actions" onClose={editing ? () => setEditing(null) : close}>
      {editing ? (
        <ActionEditor key={editing.def.id} initial={editing.def} isNew={editing.isNew} onClose={() => setEditing(null)} onError={onError} />
      ) : (
        <div className="ca-rename__body">
          <div className="ca-chat__hint">
            {t('customActions.intro')} <a href={DOCS} target="_blank" rel="noreferrer">{t('customActions.docs')}</a>
          </div>
          {list.length ? list.map((def) => (
            <div key={def.id} className="ca-memory__row ca-actions__row">
              <span className="ca-icon">{Icons.bolt}</span>
              <span className="ca-menu__grow ca-actions__name">
                <span>{def.name}</span>
                <span className="ca-chat__hint">{t(`customActions.place.${placeOf(def)}`)}</span>
                {def.source && <SourceLine path={def.source.path} stale={isStale(def, hashes)} onRelink={() => run(refresh(def, def.source!.path))} />}
              </span>
              <button type="button" className="ca-panel__icon" title={t('customActions.edit')} onClick={() => setEditing({ def, isNew: false })}>{Icons.settings}</button>
              <button type="button" className="ca-panel__icon" title={t('customActions.export')} onClick={() => exportAction(def)}>{Icons.download}</button>
              <button type="button" className="ca-panel__icon" title={t('common.delete')} onClick={() => remove(def)}>{Icons.trash}</button>
            </div>
          )) : <div className="ca-side__empty">{t('customActions.empty')}</div>}
          {problem && <div className="ca-workflows__warn">{problem}</div>}
          <div className="ca-chat__hint">{t('customActions.apiHint')} {t('links.hint')}</div>
          <input ref={workflowFile} type="file" accept=".json,application/json" hidden onChange={(e) => { run(fromWorkflow(e.target.files?.[0])); e.target.value = '' }} />
          <input ref={importFile} type="file" accept=".json,application/json" hidden onChange={(e) => { run(importAction(e.target.files?.[0])); e.target.value = '' }} />
          <div className="ca-panel__foot">
            <button type="button" className="ca-panel__secondary" onClick={() => importFile.current?.click()}>{t('customActions.import')}</button>
            <button type="button" className="ca-panel__secondary" onClick={() => workflowFile.current?.click()}>{t('customActions.newAction')}</button>
            <button type="button" className="ca-panel__primary" onClick={close}>{t('common.done')}</button>
          </div>
        </div>
      )}
    </Modal>
  )
}
