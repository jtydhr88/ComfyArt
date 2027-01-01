import { useMemo, useState, type ReactNode } from 'react'
import { checkAction, problemText } from './check'
import { ExposePanel, type ExposeUi } from './ExposePanel'
import { isStale, linkedTo, relink, unlink } from './link'
import { suggestIo } from './markers'
import { createAction, retargetInput, retargetOutput, withIo } from './rebind'
import type { ActionDef, ObjectInfo, PromptGraph, Translate } from './types'

export interface LinkHost {
  workflow: { path: string; name: string } | null
  actions: ActionDef[]
  sources: Record<string, string>
  objectInfo: ObjectInfo
  capture: () => Promise<PromptGraph>
  push: (path: string, graph: PromptGraph) => Promise<string>
  save: (def: ActionDef) => Promise<void>
}

export interface LinkPanelProps {
  host: LinkHost
  t: Translate
  ui: ExposeUi
  children?: ReactNode
}

interface EditorProps {
  def: ActionDef
  objectInfo: ObjectInfo
  busy: boolean
  onChange: (def: ActionDef) => void
  onSave: (def: ActionDef) => void
  onCancel: () => void
  t: Translate
  ui: ExposeUi
}

function Editor({ def, objectInfo, busy, onChange, onSave, onCancel, t, ui }: EditorProps) {
  const problems = useMemo(() => checkAction(def, objectInfo), [def, objectInfo])
  const ready = !!def.name.trim() && !problems.some((p) => p.level === 'error') && !busy
  const save = () => onSave({ ...def, name: def.name.trim(), description: def.description?.trim() || undefined })
  return (
    <div className="ak-link-editor">
      <div className="ak-link-field" data-field="name">
        <span>{t('actionkit.link.name')}</span>
        <ui.TextField label={t('actionkit.link.name')} value={def.name} onChange={(name) => onChange({ ...def, name })} />
      </div>
      <div className="ak-link-field" data-field="description">
        <span>{t('actionkit.link.description')}</span>
        <ui.TextField label={t('actionkit.link.description')} value={def.description ?? ''} onChange={(description) => onChange({ ...def, description })} />
      </div>
      <ExposePanel graph={def.workflow} objectInfo={objectInfo} io={def.io} nodes={def.nodes} t={t} ui={ui}
        onChange={(io) => onChange(withIo(def, io))}
        onRetargetInput={(i, w) => onChange(retargetInput(def, i, w))}
        onRetargetOutput={(i, n) => onChange(retargetOutput(def, i, n))} />
      {problems.length ? (
        <ul className="ak-problems">
          {problems.map((p, i) => <li key={i} data-level={p.level}>{problemText(p, t)}</li>)}
        </ul>
      ) : null}
      <div className="ak-link-buttons">
        <button type="button" data-action="cancel" disabled={busy} onClick={onCancel}>{t('actionkit.link.cancel')}</button>
        <button type="button" data-action="save" disabled={!ready} onClick={save}>{t('actionkit.link.save')}</button>
      </div>
    </div>
  )
}

export function LinkPanel({ host, t, ui, children }: LinkPanelProps) {
  const [draft, setDraft] = useState<ActionDef | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { workflow, objectInfo } = host

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const pushed = async (path: string) => {
    const graph = await host.capture()
    return { graph, hash: await host.push(path, graph) }
  }

  const refresh = (def: ActionDef, path: string) => void run(async () => {
    const { graph, hash } = await pushed(path)
    const next = relink(def, graph, hash)
    const settled = !next.unmatched.length && !next.unmatchedOutputs.length && !checkAction(next.def, objectInfo).some((p) => p.level === 'error')
    if (settled) await host.save(next.def)
    else setDraft(next.def)
  })

  const create = (path: string, name: string) => void run(async () => {
    const { graph, hash } = await pushed(path)
    setDraft(createAction({ name: name.replace(/(\.app)?\.json$/i, ''), workflow: graph, io: suggestIo(graph, objectInfo), source: { path, hash } }))
  })

  const finish = (def: ActionDef) => void run(async () => {
    await host.save(def)
    setDraft(null)
  })

  const cancel = () => {
    setDraft(null)
    setError('')
  }

  const problem = error ? <div className="ak-link-error" data-error="1">{error}</div> : null
  if (draft) {
    return (
      <div className="ak-link">
        <Editor def={draft} objectInfo={objectInfo} busy={busy} onChange={setDraft} onSave={finish} onCancel={cancel} t={t} ui={ui} />
        {problem}
      </div>
    )
  }
  if (!workflow) return <div className="ak-link"><div className="ak-link-hint">{t('actionkit.link.saveFirst')}</div></div>
  return (
    <div className="ak-link">
      <div className="ak-link-list">
        {linkedTo(host.actions, workflow.path).map((def) => {
          const state = isStale(def, host.sources) ? 'stale' : 'synced'
          return (
            <div key={def.id} className="ak-link-action" data-state={state}>
              <span className="ak-link-name">{def.name}</span>
              <span className="ak-link-state">{t(`actionkit.link.${state}`)}</span>
              <span className="ak-link-buttons">
                <button type="button" data-action="edit" disabled={busy} onClick={() => setDraft(def)}>{t('actionkit.link.edit')}</button>
                <button type="button" data-action="relink" disabled={busy} onClick={() => refresh(def, workflow.path)}>{t('actionkit.link.relink')}</button>
                <button type="button" data-action="unlink" disabled={busy} onClick={() => void run(() => host.save(unlink(def)))}>{t('actionkit.link.unlink')}</button>
              </span>
            </div>
          )
        })}
      </div>
      <button type="button" className="ak-link-create" data-action="create" disabled={busy} onClick={() => create(workflow.path, workflow.name)}>{t('actionkit.link.create')}</button>
      {problem}
      {children}
    </div>
  )
}
