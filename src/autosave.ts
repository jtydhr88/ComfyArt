import { atom, getSnapshot, type Editor } from 'tldraw'

import { maybeSaveVersion } from './history'
import { errorText } from './jobs'
import { coversOf, saveProject } from './projects'

export type SaveState = 'saved' | 'pending' | 'saving' | 'error'

const SAVE_DELAY = 800

export const saveStateAtom = atom<{ state: SaveState; error?: string; time?: number }>('save state', { state: 'saved' })

let flushCurrent: (() => Promise<void>) | null = null

export const saveNow = () => flushCurrent?.() ?? Promise.resolve()

export function startAutosave(editor: Editor, id: string, canSave: () => boolean, onSaved: () => void) {
  let timer = 0
  let changed = 0
  let running: Promise<void> | null = null
  const save = async () => {
    clearTimeout(timer)
    timer = 0
    if (!canSave()) return
    while (running) await running
    if (!canSave()) return
    saveStateAtom.set({ state: 'saving' })
    running = saveProject(id, getSnapshot(editor.store), editor.getDocumentSettings().name, coversOf(editor.store.allRecords()))
      .then(() => {
        saveStateAtom.set({ state: timer ? 'pending' : 'saved', time: Date.now() })
        onSaved()
        maybeSaveVersion(id, () => getSnapshot(editor.store), editor.store.query.records('shape').get().length)
      })
      .catch((e) => { saveStateAtom.set({ state: 'error', error: errorText(e) }) })
      .finally(() => { running = null })
    await running
  }
  const due = () => {
    const wait = changed + SAVE_DELAY - Date.now()
    if (wait > 0) timer = window.setTimeout(due, wait)
    else void save()
  }
  const stop = editor.store.listen(() => {
    changed = Date.now()
    if (saveStateAtom.get().state !== 'pending') saveStateAtom.set({ state: 'pending' })
    if (!timer) timer = window.setTimeout(due, SAVE_DELAY)
  }, { scope: 'document' })
  const warn = (e: BeforeUnloadEvent) => {
    if (saveStateAtom.get().state !== 'saved' && canSave()) e.preventDefault()
  }
  const onHide = () => { if (document.hidden && timer) void save() }
  window.addEventListener('beforeunload', warn)
  document.addEventListener('visibilitychange', onHide)
  flushCurrent = save
  return {
    save,
    stop: () => {
      stop()
      clearTimeout(timer)
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', onHide)
      flushCurrent = null
    },
  }
}
