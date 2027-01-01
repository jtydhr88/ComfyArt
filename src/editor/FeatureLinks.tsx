import { Fragment, useMemo, useState } from 'react'

import type { ObjectInfo, PromptGraph } from '../actionkit/types'
import { checkWorkflow, missingMarkers, workflowFile, type CustomAction } from '../customMarkers'
import { t } from '../i18n'
import { isStaleLink, type WorkflowLink } from '../sourceLinks'
import { FeatureForm } from './FeatureForm'
import type { Links } from './links'

const NEW = 'new'
const keyOf = (link: WorkflowLink) => `${link.action}/${link.file}`

interface Props {
  links: Links
  workflow: { path: string; name: string }
  objectInfo: ObjectInfo
}

export function FeatureLinks({ links, workflow, objectInfo }: Props) {
  const { sources, workflows } = links.store.use()
  const [form, setForm] = useState('')
  const [graph, setGraph] = useState<PromptGraph>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const placeable = useMemo(() => links.placeable(graph), [links, graph])
  const { path } = workflow

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await work()
      await links.load()
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const capture = async () => {
    const now = await links.capture()
    setGraph(now)
    return now
  }

  const checked = async (now: PromptGraph, feature: CustomAction) => {
    const source = { path, hash: await links.server.push(path, now) }
    const { errors } = checkWorkflow(now, feature)
    if (errors.length) throw new Error(errors.join('\n'))
    return source
  }

  const replace = async (link: WorkflowLink, now: PromptGraph) => {
    const source = await checked(now, link.action as CustomAction)
    await links.server.saveWorkflow(link.action, link.file, now, source)
    setForm('')
  }

  const relink = (link: WorkflowLink) => run(async () => {
    const now = await capture()
    if (missingMarkers(now, link.action as CustomAction).length) setForm(keyOf(link))
    else await replace(link, now)
  })

  const mark = (link: WorkflowLink, titles: Record<string, string>) => run(async () => {
    await links.retitle(path, titles, objectInfo, link)
    await replace(link, await capture())
  })

  const add = (titles: Record<string, string>, feature: CustomAction, name: string) => run(async () => {
    const file = workflowFile(name)
    if (await links.server.readWorkflow(feature, file)) throw new Error(t('links.taken', file.replace(/\.json$/, '')))
    await links.retitle(path, titles, objectInfo)
    const now = await capture()
    const source = await checked(now, feature)
    await links.server.addWorkflow(feature, file, now, source)
    setForm('')
  })

  const open = (key: string) => run(async () => {
    await capture()
    setForm(key)
  })

  const shared = {
    graph,
    placeable,
    objectInfo,
    busy,
    onRefresh: () => { if (!busy) capture().catch(fail) },
    onCancel: () => { setForm(''); setError('') },
  }

  return (
    <section className="cae-features">
      <h4>{t('links.features')}</h4>
      {workflows.filter((w) => w.path === path).map((w) => {
        const state = isStaleLink(w, sources) ? 'stale' : 'synced'
        const key = keyOf(w)
        return (
          <Fragment key={key}>
            <div className="ak-link-action" data-state={state}>
              <span className="ak-link-name">{w.file.replace(/\.json$/, '')}<small>{t(`customWorkflows.action.${w.action}`)}</small></span>
              <span className="ak-link-state">{t(`actionkit.link.${state}`)}</span>
              <span className="ak-link-buttons">
                <button type="button" data-action="edit" disabled={busy} onClick={() => void open(key)}>{t('actionkit.link.edit')}</button>
                <button type="button" data-action="relink" disabled={busy} onClick={() => void relink(w)}>{t('actionkit.link.relink')}</button>
                <button type="button" data-action="unlink" disabled={busy} onClick={() => void run(() => links.server.unlinkWorkflow(w.action, w.file))}>{t('actionkit.link.unlink')}</button>
              </span>
            </div>
            {form === key && <FeatureForm {...shared} linked={w.action as CustomAction} name={w.file} onSave={(titles) => void mark(w, titles)} />}
          </Fragment>
        )
      })}
      {form === NEW
        ? <FeatureForm {...shared} name={workflow.name} onSave={(...args) => void add(...args)} />
        : <button type="button" className="ak-link-create" disabled={busy} onClick={() => void open(NEW)}>{t('links.link')}</button>}
      {error && <div className="ak-link-error">{error}</div>}
    </section>
  )
}
