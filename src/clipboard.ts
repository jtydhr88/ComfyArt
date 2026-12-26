import { t } from './i18n'

/** Browsers only offer navigator.clipboard over HTTPS and on localhost. */
export const hasClipboardApi = () => !!navigator.clipboard

/** Writes through a copy event, the only way to reach the clipboard without navigator.clipboard. */
export function writeByEvent(data: Record<string, string>): boolean {
  const focused = document.activeElement as HTMLElement | null
  const area = document.createElement('textarea')
  area.value = ' '
  area.readOnly = true
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'
  let written = false
  const onCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return
    e.preventDefault()
    e.stopImmediatePropagation()
    for (const [type, value] of Object.entries(data)) e.clipboardData.setData(type, value)
    written = true
  }
  document.body.appendChild(area)
  window.addEventListener('copy', onCopy, true)
  try {
    area.focus({ preventScroll: true })
    area.setSelectionRange(0, area.value.length)
    return document.execCommand('copy') && written
  } finally {
    window.removeEventListener('copy', onCopy, true)
    area.remove()
    focused?.focus?.({ preventScroll: true })
  }
}

export async function copyText(text: string): Promise<void> {
  if (hasClipboardApi()) {
    try {
      return await navigator.clipboard.writeText(text)
    } catch { }
  }
  if (!writeByEvent({ 'text/plain': text })) throw new Error(t('clipboard.copyFailed'))
}
