import { useState } from 'react'
import { atom, useValue, type Editor, type TLShape } from 'tldraw'

import type { MediaKind } from '../actionkit/types'
import { toolActions } from '../customActions'
import type { ErrorSink } from '../jobs'
import { readLocal, writeLocal } from '../localPrefs'
import { t } from '../i18n'
import { actionsOpenAtom } from './ActionsDialog'
import { openAction } from './actionState'
import { Icons } from './icons'
import { Popover } from './Popover'

const PINS_KEY = 'comfyart.actionPins'

function readPins(): string[] {
  try {
    const list = JSON.parse(readLocal(PINS_KEY) ?? '[]')
    return Array.isArray(list) ? list.map(String) : []
  } catch {
    return []
  }
}

const pinsAtom = atom<string[]>('action pins', readPins())

function togglePin(id: string) {
  const list = pinsAtom.get()
  pinsAtom.set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  writeLocal(PINS_KEY, JSON.stringify(pinsAtom.get()))
}

export function ActionMenu({ editor, shape, kind, pins, onDone, onError }: { editor: Editor; shape: TLShape; kind: MediaKind; pins?: boolean; onDone: () => void; onError: ErrorSink }) {
  const list = useValue('tool actions', () => toolActions(kind), [kind])
  const pinned = useValue(pinsAtom)
  return (
    <div className="ca-menu">
      {list.map((def) => (
        <div key={def.id} className="ca-action__item">
          <button type="button" className="ca-menu__item ca-menu__grow" title={def.description} onClick={() => { onDone(); openAction(editor, def, shape, onError) }}>
            <span className="ca-icon">{Icons.bolt}</span><span className="ca-menu__grow">{def.name}</span>
          </button>
          {pins && (
            <button type="button" className="ca-panel__icon" data-on={pinned.includes(def.id) || undefined} title={pinned.includes(def.id) ? t('customActions.unpin') : t('customActions.pin')} onClick={() => togglePin(def.id)}>{Icons.pin}</button>
          )}
        </div>
      ))}
      {list.length > 0 && <div className="ca-menu__sep" />}
      <button type="button" className="ca-menu__item" onClick={() => { onDone(); actionsOpenAtom.set(true) }}>
        <span className="ca-icon">{Icons.grid}</span><span className="ca-menu__grow">{t('customActions.manage')}</span>
      </button>
    </div>
  )
}

export function ActionTools({ editor, shape, kind, onError }: { editor: Editor; shape: TLShape; kind: MediaKind; onError: ErrorSink }) {
  const [open, setOpen] = useState(false)
  const list = useValue('tool actions', () => toolActions(kind), [kind])
  const pinned = useValue(pinsAtom)
  if (!list.length) return null
  return (
    <>
      {list.filter((def) => pinned.includes(def.id)).map((def) => (
        <button key={def.id} type="button" className="ca-bar__btn" title={def.description} onClick={() => openAction(editor, def, shape, onError)}>
          <span className="ca-icon">{Icons.bolt}</span><span>{def.name}</span>
        </button>
      ))}
      <Popover
        open={open}
        onOpenChange={setOpen}
        trigger={({ open: o, toggle }) => (
          <button type="button" className="ca-bar__btn" data-open={o || undefined} title={t('customActions.title')} onClick={toggle}>
            <span className="ca-icon">{Icons.bolt}</span><span>{t('customActions.title')}</span>
          </button>
        )}
      >
        <ActionMenu editor={editor} shape={shape} kind={kind} pins onDone={() => setOpen(false)} onError={onError} />
      </Popover>
    </>
  )
}
