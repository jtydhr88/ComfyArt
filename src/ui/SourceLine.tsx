import { t } from '../i18n'
import { sourceName } from '../sourceLinks'

interface Props {
  path: string
  stale?: boolean
  onRelink?: () => void
  onUnlink?: () => void
}

export function SourceLine({ path, stale, onRelink, onUnlink }: Props) {
  const source = t('links.source', sourceName(path))
  return (
    <div className="ca-source">
      <span title={source}>{source}</span>
      {stale && <em>{t('actionkit.link.stale')}</em>}
      {stale && onRelink && <button type="button" className="ca-panel__secondary" onClick={onRelink}>{t('actionkit.link.relink')}</button>}
      {onUnlink && <button type="button" className="ca-panel__secondary" onClick={onUnlink}>{t('actionkit.link.unlink')}</button>}
    </div>
  )
}
