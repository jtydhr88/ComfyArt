import { readLocal, writeLocal } from './localPrefs'

export type Lang = 'zh' | 'en'

const KEY = 'comfyart.lang'

export let lang: Lang = 'en'
let messages: Record<string, string> = {}

function storedLang(): Lang | null {
  const v = readLocal(KEY)
  return v === 'zh' || v === 'en' ? v : null
}

export function setMessages(next: Lang, texts: Record<string, string>) {
  lang = next
  messages = texts
}

export async function initLocale() {
  let next = storedLang()
  if (!next) {
    const res = await fetch('/api/settings/Comfy.Locale').catch(() => null)
    const value = res?.ok ? await res.json().catch(() => null) : null
    next = String(value || navigator.language).toLowerCase().startsWith('zh') ? 'zh' : 'en'
  }
  document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en'
  setMessages(next, (await (next === 'zh' ? import('./locales/zh') : import('./locales/en'))).default)
}

export function setLang(next: Lang) {
  writeLocal(KEY, next)
  location.reload()
}

export function t(key: string, ...args: (string | number)[]): string {
  const text = messages[key] ?? key
  return args.length ? text.replace(/\{(\d+)\}/g, (m, i) => (i < args.length ? String(args[i]) : m)) : text
}

export function timeAgo(time: number): string {
  const m = Math.floor((Date.now() - time) / 60000)
  if (m < 1) return t('common.justNow')
  if (m < 60) return t('common.minAgo', m)
  if (m < 1440) return t('common.hAgo', Math.floor(m / 60))
  return new Date(time).toLocaleString()
}
