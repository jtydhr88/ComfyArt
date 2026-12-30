import { react, type Editor, type TLPageId } from 'tldraw'

import { draftAtom } from './agent'
import { comfyUser } from './comfy'
import { readLocal, writeLocal } from './localPrefs'
import { parseSession, type Session } from './sessionStore'
import { chatViewAtom } from './ui/AgentPanel'

const SAVE_DELAY = 500

const keyOf = (project: string) => ['comfyart.session', comfyUser(), project].filter(Boolean).join('.')

export const savedSession = (project: string) => parseSession(readLocal(keyOf(project)))

export function restorePanel({ draft, view }: Session) {
  if (draft) draftAtom.set(draft)
  if (view) chatViewAtom.set(view)
}

export function restoreView(editor: Editor, { page, camera }: Session): boolean {
  if (!page || !camera || !editor.getPage(page as TLPageId)) return false
  editor.setCurrentPage(page as TLPageId)
  editor.setCamera(camera, { immediate: true })
  const content = editor.getCurrentPageBounds()
  return !content || editor.getViewportPageBounds().collides(content)
}

export function trackSession(editor: Editor, project: string, saved: Session, viewReady: () => boolean, isStale: () => boolean) {
  let timer = 0
  let next = saved
  const save = () => {
    if (!timer) return
    clearTimeout(timer)
    timer = 0
    if (!isStale()) writeLocal(keyOf(project), JSON.stringify(next))
  }
  const stop = react('session', () => {
    const { x, y, z } = editor.getCamera()
    const view = viewReady() ? { page: editor.getCurrentPageId(), camera: { x, y, z } } : { page: saved.page, camera: saved.camera }
    next = { draft: draftAtom.get(), view: chatViewAtom.get() === 'closed' ? 'closed' : 'open', ...view }
    if (!timer) timer = window.setTimeout(save, SAVE_DELAY)
  })
  const onHide = () => { if (document.hidden) save() }
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', save)
  return () => {
    save()
    stop()
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', save)
  }
}
