import { useEffect, useRef, useState } from 'react'
import { atom, useValue } from 'tldraw'

import { checkWorkflow, CUSTOM_ACTIONS, parseApiWorkflow, rulesText, type CustomAction, type CustomGroup } from '../customMarkers'
import { addCustomWorkflow, customFilesAtom, customLabel, deleteCustomWorkflow, loadCustomWorkflows, PICKED_ACTIONS, setToolWorkflow, toolWorkflowsAtom } from '../customWorkflows'
import { errorText } from '../jobs'
import { CopyButton } from './CopyButton'
import { Icons } from './icons'
import { Modal } from './Modal'
import { t } from '../i18n'

export const workflowsOpenAtom = atom('workflows open', false)

const DOCS = 'https://comfyart.org/guides/custom-workflows'
type Tab = 'image' | 'edit' | 'tools' | 'video' | 'model' | 'audio' | 'help'
const TABS: { id: Tab; groups: CustomGroup[] }[] = [
  { id: 'image', groups: ['image'] },
  { id: 'edit', groups: ['edit'] },
  { id: 'tools', groups: ['tools'] },
  { id: 'video', groups: ['video'] },
  { id: 'model', groups: ['model'] },
  { id: 'audio', groups: ['audio'] },
  { id: 'help', groups: [] },
]

function PathHint() {
  const text = t('customWorkflows.where')
  const marker = 'comfyart/workflows/'
  const i = text.indexOf(marker)
  if (i < 0) return <>{text}</>
  const tail = text.slice(i + marker.length)
  const end = tail.search(/[\s\u3002.,]/)
  const path = marker + (end < 0 ? tail : tail.slice(0, end))
  return <>{text.slice(0, i)}<code className="ca-wf__code">{path}</code>{text.slice(i + path.length)}</>
}

export function WorkflowsDialog({ onError }: { onError: (msg: string) => void }) {
  const open = useValue(workflowsOpenAtom)
  const files = useValue(customFilesAtom)
  const picked = useValue(toolWorkflowsAtom)
  const [tab, setTab] = useState<Tab>('image')
  const upload = useRef<HTMLInputElement>(null)
  const target = useRef<CustomAction>('generate')
  const run = (p: Promise<unknown>) => void p.catch((e) => onError(errorText(e)))

  useEffect(() => {
    if (open) run(loadCustomWorkflows())
  }, [open])

  if (!open) return null

  const add = async (action: CustomAction, file: File | undefined) => {
    if (!file) return
    const graph = parseApiWorkflow(await file.text())
    const { errors } = checkWorkflow(graph, action)
    if (errors.length) throw new Error(`${file.name}: ${errors.join(' ')}`)
    await addCustomWorkflow(action, file.name, graph)
  }

  const groups = TABS.find((x) => x.id === tab)!.groups

  return (
    <Modal title={t('customWorkflows.title')} className="ca-workflows" onClose={() => workflowsOpenAtom.set(false)}>
      <div className="ca-wf">
        <nav className="ca-wf__nav" aria-label={t('customWorkflows.title')}>
          {TABS.map(({ id }) => (
            <button key={id} type="button" className={`ca-wf__tab${tab === id ? ' is-on' : ''}`} onClick={() => setTab(id)}>
              {t(`customWorkflows.tab.${id}`)}
            </button>
          ))}
        </nav>
        <div className="ca-wf__main">
          {tab === 'help' ? (
            <div className="ca-wf__help">
              <div className="ca-wf__help-title">{t('customWorkflows.helpTitle')}</div>
              <div className="ca-chat__hint">
                {t('customWorkflows.intro')} <a href={DOCS} target="_blank" rel="noreferrer">{t('customWorkflows.docs')}</a>
              </div>
              <div className="ca-wf__help-card">
                <div>{t('customWorkflows.agentHint')}</div>
                <CopyButton text={rulesText()} />
              </div>
              <div className="ca-wf__help-card">
                <PathHint />
              </div>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group} className="ca-workflows__group">
                <div className="ca-gen__label">{t(`customWorkflows.group.${group}`)}</div>
                {CUSTOM_ACTIONS.filter((a) => a.group === group).map(({ id }) => (
                  <div key={id} className="ca-workflows__row">
                    <span className="ca-menu__grow">{t(`customWorkflows.action.${id}`)}</span>
                    {!PICKED_ACTIONS.includes(id) && !!files[id]?.length && (
                      <select className="ca-panel__input" aria-label={t('customWorkflows.runs', t(`customWorkflows.action.${id}`))} title={picked[id] ? customLabel(picked[id]) : t('customWorkflows.builtIn')} value={picked[id] ?? ''} onChange={(e) => run(setToolWorkflow(id, e.target.value || null))}>
                        <option value="">{t('customWorkflows.builtIn')}</option>
                        {files[id]!.map(({ file }) => <option key={file} value={file}>{customLabel(file)}</option>)}
                      </select>
                    )}
                    <button type="button" className="ca-panel__icon" title={`${t('customWorkflows.upload')} (comfyart/workflows/${id}/)`} onClick={() => { target.current = id; upload.current?.click() }}>{Icons.upload}</button>
                    {(files[id] ?? []).map(({ file, errors }) => (
                      <div key={file} className="ca-workflows__file">
                        <span className="ca-menu__grow">{customLabel(file)}</span>
                        <button type="button" className="ca-panel__icon" title={t('common.delete')} onClick={() => run(deleteCustomWorkflow(id, file))}>{Icons.trash}</button>
                        {errors.length > 0 && <span className="ca-workflows__warn">{errors.join(' ')}</span>}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
      <input ref={upload} type="file" accept=".json,application/json" hidden onChange={(e) => { run(add(target.current, e.target.files?.[0])); e.target.value = '' }} />
      <div className="ca-panel__foot ca-wf__foot">
        <button type="button" className="ca-panel__primary" onClick={() => workflowsOpenAtom.set(false)}>{t('common.done')}</button>
      </div>
    </Modal>
  )
}
