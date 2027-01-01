import { useEffect, useRef, useState } from 'react'
import { atom, useValue } from 'tldraw'

import { checkWorkflow, CUSTOM_ACTIONS, parseApiWorkflow, PICKED_ACTIONS, rulesText, type CustomAction, type CustomGroup } from '../customMarkers'
import { addCustomWorkflow, customFilesAtom, customLabel, deleteCustomWorkflow, loadCustomWorkflows, relinkCustomWorkflow, setToolWorkflow, toolWorkflowsAtom, unlinkCustomWorkflow } from '../customWorkflows'
import { errorText } from '../jobs'
import { isStaleLink } from '../sourceLinks'
import { hashesAtom, loadSources, workflowLinksAtom } from '../sources'
import { CopyButton } from './CopyButton'
import { Icons } from './icons'
import { Modal } from './Modal'
import { SourceLine } from './SourceLine'
import { defaultTab, GROUPS, issueOf, withCode, type Tab } from './workflowTabs'
import { t } from '../i18n'

export const workflowsOpenAtom = atom('workflows open', false)

const DOCS = 'https://comfyart.org/guides/custom-workflows'

export function WorkflowsDialog({ onError }: { onError: (msg: string) => void }) {
  const open = useValue(workflowsOpenAtom)
  const files = useValue(customFilesAtom)
  const picked = useValue(toolWorkflowsAtom)
  const hashes = useValue(hashesAtom)
  const links = useValue(workflowLinksAtom)
  const [chosen, setChosen] = useState<Tab | null>(null)
  const upload = useRef<HTMLInputElement>(null)
  const target = useRef<CustomAction>('generate')
  const run = (p: Promise<unknown>) => void p.catch((e) => onError(errorText(e)))

  useEffect(() => {
    if (open) run(Promise.all([loadCustomWorkflows(), loadSources()]))
  }, [open])

  if (!open) return null

  const add = async (action: CustomAction, file: File | undefined) => {
    if (!file) return
    const graph = parseApiWorkflow(await file.text())
    const { errors } = checkWorkflow(graph, action)
    if (errors.length) throw new Error(`${file.name}: ${errors.join(' ')}`)
    await addCustomWorkflow(action, file.name, graph)
  }

  const filesOf = (group: CustomGroup) => CUSTOM_ACTIONS.filter((a) => a.group === group).flatMap(({ id }) => files[id] ?? [])
  const tab = chosen ?? defaultTab(filesOf)
  const tabs: Tab[] = [...GROUPS, 'help']
  const close = () => {
    setChosen(null)
    workflowsOpenAtom.set(false)
  }

  return (
    <Modal title={t('customWorkflows.title')} className="ca-wf" onClose={close}>
      <div className="ca-wf__body">
        <div className="ca-utabs ca-utabs--side" role="tablist">
          {tabs.map((id) => {
            const issue = id === 'help' ? undefined : issueOf(filesOf(id))
            const note = issue && t(issue === 'error' ? 'customWorkflows.hasErrors' : 'customWorkflows.hasWarnings')
            return (
              <button key={id} id={`ca-wf-tab-${id}`} type="button" role="tab" aria-controls="ca-wf-panel" aria-selected={tab === id} className="ca-utabs__tab" data-on={tab === id || undefined} onClick={() => setChosen(id)}>
                <span className="ca-menu__grow">{t(id === 'help' ? 'customWorkflows.help' : `customWorkflows.group.${id}`)}</span>
                {issue && <span className="ca-wf__dot" data-level={issue} role="img" aria-label={note} title={note} />}
              </button>
            )
          })}
        </div>
        <div id="ca-wf-panel" className="ca-wf__main" role="tabpanel" aria-labelledby={`ca-wf-tab-${tab}`}>
          {tab === 'help' ? (
            <>
              <p className="ca-wf__text">{t('customWorkflows.intro')} <a href={DOCS} target="_blank" rel="noreferrer">{t('customWorkflows.docs')}</a></p>
              <div className="ca-wf__agent">
                <span className="ca-menu__grow ca-chat__hint">{t('customWorkflows.agentHint')}</span>
                <CopyButton text={rulesText()} className="ca-panel__icon" />
              </div>
              <p className="ca-wf__text">{t('links.hint')}</p>
              <p className="ca-wf__text">{withCode(t('customWorkflows.where'), 'comfyart/workflows/')}</p>
            </>
          ) : (
            <div className="ca-workflows__group">
              {CUSTOM_ACTIONS.filter((a) => a.group === tab).map(({ id }) => (
                <div key={id} className="ca-workflows__row">
                  <span className="ca-menu__grow">{t(`customWorkflows.action.${id}`)}</span>
                  {!PICKED_ACTIONS.includes(id) && !!files[id]?.length && (
                    <select className="ca-panel__input" aria-label={t('customWorkflows.runs', t(`customWorkflows.action.${id}`))} title={picked[id] ? customLabel(picked[id]) : t('customWorkflows.builtIn')} value={picked[id] ?? ''} onChange={(e) => run(setToolWorkflow(id, e.target.value || null))}>
                      <option value="">{t('customWorkflows.builtIn')}</option>
                      {files[id]!.map(({ file }) => <option key={file} value={file}>{customLabel(file)}</option>)}
                    </select>
                  )}
                  <button type="button" className="ca-panel__icon" title={`${t('customWorkflows.upload')} (comfyart/workflows/${id}/)`} onClick={() => { target.current = id; upload.current?.click() }}>{Icons.upload}</button>
                  {(files[id] ?? []).map(({ file, errors, warnings }) => {
                    const link = links.find((w) => w.action === id && w.file === file)
                    return (
                      <div key={file} className="ca-workflows__file">
                        <span className="ca-menu__grow">{customLabel(file)}</span>
                        <button type="button" className="ca-panel__icon" title={t('common.delete')} onClick={() => { setChosen(tab); run(deleteCustomWorkflow(id, file)) }}>{Icons.trash}</button>
                        {link && (
                          <SourceLine
                            path={link.path}
                            stale={isStaleLink(link, hashes)}
                            onRelink={() => run(relinkCustomWorkflow(id, file, { path: link.path, hash: hashes[link.path] }))}
                            onUnlink={() => run(unlinkCustomWorkflow(id, file))}
                          />
                        )}
                        {errors.length > 0 && <span className="ca-workflows__warn">{errors.join(' ')}</span>}
                        {warnings.length > 0 && <span className="ca-workflows__warn ca-workflows__warn--soft">{warnings.join(' ')}</span>}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <input ref={upload} type="file" accept=".json,application/json" hidden onChange={(e) => { run(add(target.current, e.target.files?.[0])); e.target.value = '' }} />
      <div className="ca-panel__foot ca-wf__foot">
        <button type="button" className="ca-panel__primary" onClick={close}>{t('common.done')}</button>
      </div>
    </Modal>
  )
}
