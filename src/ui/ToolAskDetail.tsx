import type { ToolAsk } from '../toolAsk'
import { t } from '../i18n'

const LISTS = ['steps', 'documents', 'packages'] as const

export function ToolAskDetail({ ask }: { ask: ToolAsk }) {
  const { target } = ask
  return (
    <>
      {ask.kind === 'app_access' && <div className="ca-chat__hint">{t('toolAsk.accessDetail', ask.app || ask.prompt || '')}</div>}
      {ask.kind === 'app_save_op' && (
        <>
          <div className="ca-chat__hint">{ask.name}</div>
          {ask.replaces && <div className="ca-chat__notice" data-level="warn">{t('toolAsk.replaces')}</div>}
          {ask.description && <div className="ca-ask__text">{ask.description}</div>}
          {!!ask.params?.length && <div className="ca-chat__hint">{t('toolAsk.params', ask.params.join(t('common.listSep')))}</div>}
        </>
      )}
      {target?.name && <div className="ca-ask__title">{target.name}</div>}
      {target?.path && <div className="ca-chat__hint ca-ask__text">{target.path}</div>}
      {target?.unsaved && <div className="ca-chat__notice" data-level="warn">{t('toolAsk.target.unsaved')}</div>}
      {target?.writes && <div className="ca-ask__text">{t('toolAsk.target.writes', target.writes)}</div>}
      {target && LISTS.filter((key) => target[key]).map((key) => (
        <div key={key} className="ca-ask__text">
          <div className="ca-chat__hint">{t(`toolAsk.target.${key}`)}</div>
          {target[key]!.length ? target[key]!.join('\n') : t('common.none')}
        </div>
      ))}
      {ask.detail && <div className="ca-chat__hint ca-ask__text">{ask.detail}</div>}
      {ask.code && <pre className="ca-ask__code">{ask.code}</pre>}
      {ask.each_time && <div className="ca-chat__hint">{t('toolAsk.everyTime')}</div>}
    </>
  )
}
