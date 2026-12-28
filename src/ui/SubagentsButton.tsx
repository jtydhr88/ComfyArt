import { useValue } from 'tldraw'

import { setSubagents, subagentsAtom } from '../bot'
import { t } from '../i18n'
import { Icons } from './icons'

export function SubagentsButton() {
  const on = useValue(subagentsAtom)
  const label = `${t('bot.subagents')}: ${t('bot.subagentsHint')}`
  return (
    <button type="button" className="ca-bar__btn ca-bar__btn--icon ca-subagents" aria-pressed={on} aria-label={label} data-on={on || undefined} title={label} onClick={() => setSubagents(!on)}>
      <span className="ca-icon">{Icons.agents}</span>
    </button>
  )
}
