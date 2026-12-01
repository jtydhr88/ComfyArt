import { useEffect, useState } from 'react'

import { isViewUrl } from '../comfy'
import { t } from '../i18n'

export type SourceState = 'ok' | 'missing' | 'noPreview'

export function useSourceState(src: string | null | undefined, preview: string | null | undefined): SourceState {
  const [state, setState] = useState<SourceState>('ok')
  useEffect(() => {
    setState('ok')
    if (!src || !preview || !isViewUrl(src)) return
    let live = true
    const img = new Image()
    img.onerror = () => {
      fetch(src, { method: 'HEAD' }).then((r) => { if (live) setState(r.ok ? 'noPreview' : 'missing') }, () => {})
    }
    img.src = preview
    return () => { live = false }
  }, [src, preview])
  return state
}

export function MissingSource() {
  return (
    <div className="ca-missing" role="status">
      <span className="ca-missing__title">{t('common.sourceMissing')}</span>
      <span>{t('common.sourceMissingHint')}</span>
    </div>
  )
}
