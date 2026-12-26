import type { BotBlock } from './bot'
import { lang, t } from './i18n'

export interface ToolAsk extends Omit<BotBlock, 'target' | 'detail'> {
  app?: string
  effect?: string
  title?: Record<string, string>
  each_time?: boolean
  detail?: string
  intent?: string
  code?: string
  target?: { name?: string; path?: string; unsaved?: boolean; writes?: string; steps?: string[]; documents?: string[]; packages?: string[] }
  description?: string
  params?: string[]
  replaces?: boolean
}

const KINDS = ['app_access', 'app_effect', 'app_save_op']
const LAST = ['deny', 'always', 'chat', 'once', 'save']

export const toolAskOf = (b: BotBlock): ToolAsk | null => (KINDS.includes(b.kind ?? '') ? b as unknown as ToolAsk : null)

const worded = (key: string, fallback: string, ...args: string[]) => {
  const text = t(key, ...args)
  return text === key ? fallback : text
}

export function toolAskTitle(ask: ToolAsk): string {
  const what = ask.intent || (ask.title?.[lang] ?? ask.title?.en ?? '')
  if (ask.kind === 'app_access') return t('toolAsk.access', ask.app || ask.prompt || '')
  if (ask.kind === 'app_save_op') return t('toolAsk.saveOp', ask.app ?? '', what)
  return worded(`toolAsk.effect.${ask.effect}`, ask.prompt ?? '', ask.app ?? '', what)
}

export function toolAskOption(ask: ToolAsk, o: { id: string; label: string }): string {
  return worded(`toolAsk.option.${ask.kind === 'app_save_op' && o.id === 'deny' ? 'dontSave' : o.id}`, o.label)
}

export const toolAskOptions = (ask: ToolAsk) => [...(ask.options ?? [])].sort((a, b) => LAST.indexOf(a.id) - LAST.indexOf(b.id))
