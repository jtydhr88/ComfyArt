import { useValue } from 'tldraw'

import { setSubagents, subagentsAtom } from '../bot'
import { t } from '../i18n'
import { Switch } from './AbilitiesPanel'

export function SubagentsSwitch() {
  const on = useValue(subagentsAtom)
  return (
    <label className="ca-subagents">
      <span className="ca-menu__grow"><b>{t('bot.subagents')}</b><span className="ca-chat__hint">{t('bot.subagentsHint')}</span></span>
      <Switch on={on} onChange={setSubagents} />
    </label>
  )
}
