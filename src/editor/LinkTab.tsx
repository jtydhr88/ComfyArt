import { useEffect, useState } from 'react'

import { LinkPanel } from '../actionkit/LinkPanel'
import type { ActionDef, ObjectInfo } from '../actionkit/types'
import { t } from '../i18n'
import { EDITOR_UI } from './controls'
import { FeatureLinks } from './FeatureLinks'
import type { Links } from './links'

export function LinkTab({ links }: { links: Links }) {
  const { workflow, actions, sources } = links.store.use()
  const [objectInfo, setObjectInfo] = useState<ObjectInfo | null>(null)
  const [failed, setFailed] = useState('')
  useEffect(() => {
    Promise.all([links.server.objectInfo(), links.load()]).then(([info]) => setObjectInfo(info), (e: unknown) => setFailed(e instanceof Error ? e.message : String(e)))
  }, [links])

  const save = async (def: ActionDef) => {
    await links.server.saveAction(def)
    await links.load()
  }

  return (
    <>
      <header>ComfyArt</header>
      <div className="cae-body">
        <p>{t('links.intro')}</p>
        {failed && <div className="ak-link-error">{t('links.failed', failed)}</div>}
        {!failed && !objectInfo && <p>{t('links.loading')}</p>}
        {objectInfo && (
          <LinkPanel host={{ workflow, actions, sources, objectInfo, capture: links.capture, push: links.server.push, save }} t={t} ui={EDITOR_UI}>
            {workflow && <FeatureLinks key={workflow.path} links={links} workflow={workflow} objectInfo={objectInfo} />}
          </LinkPanel>
        )}
      </div>
    </>
  )
}
