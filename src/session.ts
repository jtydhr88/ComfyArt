import { atom, react, type Editor, type TLPageId } from 'tldraw'

import { draftAtom } from './agent'
import { chatChosenAtom, chatIdAtom } from './bot'
import { comfyUser } from './comfy'
import { readLocal, writeLocal } from './localPrefs'
import { parseSession, type Session } from './sessionStore'
import { chatViewAtom } from './ui/AgentPanel'

const PREF = 'comfyart.resumeSession'
const SAVE_DELAY = 500

const keyOf = (project: string) => ['comfyart.session', comfyUser(), project].filter(Boolean).join('.')

export const resumeOnAtom = atom('resume session', readLocal(PREF) !== '0')

export function setResumeOn(on: boolean) {
  resumeOnAtom.set(on)
  writeLocal(PREF, on ? '1' : '0')
}

export const savedSession = (project: string): Session => (resumeOnAtom.get() ? parseSession(readLocal(keyOf(project))) : {})

/** Puts the page and camera back; false when there is nothing saved or it would show an empty spot. */
export function restoreView(editor: Editor, { page, camera }: Session): boolean {
  if (!page || !camera || !editor.getPage(page as TLPageId)) return false
  const before = editor.getCurrentPageId()
  editor.setCurrentPage(page as TLPageId)
  editor.setCamera(camera, { immediate: true })
  const content = editor.getCurrentPageBounds()
  if (!content || editor.getViewportPageBounds().collides(content)) return true
  editor.setCurrentPage(before)
  return false
}

export function restorePanel({ draft, view }: Session) {
  if (draft && !draftAtom.get()) draftAtom.set(draft)
  if (view) chatViewAtom.set(view)
}

/** Keeps the saved session of the project current until the returned function is called. The saved page and camera stay until viewReady. */
export function trackSession(editor: Editor, project: string, saved: Session, viewReady: () => boolean, isStale: () => boolean): () => void {
  let timer = 0
  let next: Session = saved
  const save = () => {
    if (!timer) return
    clearTimeout(timer)
    timer = 0
    if (!isStale() && resumeOnAtom.get()) writeLocal(keyOf(project), JSON.stringify(next))
  }
  const stop = react('session', () => {
    if (!resumeOnAtom.get()) return
    const { x, y, z } = editor.getCamera()
    const chat = chatChosenAtom.get() ? chatIdAtom.get() : saved.chat
    next = { ...(chat === undefined ? {} : { chat }), draft: draftAtom.get(), view: chatViewAtom.get() === 'closed' ? 'closed' : 'open', ...(viewReady() ? { page: editor.getCurrentPageId(), camera: { x, y, z } } : { page: saved.page, camera: saved.camera }) }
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
