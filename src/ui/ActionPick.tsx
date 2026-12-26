import { useEffect, useRef, useState } from 'react'
import { useEditor, useValue, type TLShapeId } from 'tldraw'

import type { ActionInput, MediaKind } from '../actionkit/types'
import { uploadImage, viewUrl } from '../comfy'
import { errorText, fileSrc } from '../jobs'
import { t } from '../i18n'
import { actionPickAtom, fillSource, shapeKind } from './actionState'
import { AssetGrid } from './AssetPicker'
import { Icons } from './icons'
import { Popover } from './Popover'

const ACCEPT: Record<MediaKind, string> = { image: 'image/*', video: 'video/*', audio: 'audio/*', model: '.glb,.gltf,.obj,.fbx,.stl,.ply' }
const ICON: Record<MediaKind, keyof typeof Icons> = { image: 'image', video: 'video', audio: 'music', model: 'cube' }

export function ActionPick({ onError }: { onError: (msg: string) => void }) {
  const editor = useEditor()
  const pick = useValue(actionPickAtom)
  const selected = useValue('action pick selection', () => editor.getSelectedShapeIds(), [editor])

  useEffect(() => {
    if (!pick || (selected.length === 1 && selected[0] === pick.host)) return
    if (!editor.getShape(pick.host)) {
      actionPickAtom.set(null)
      return
    }
    const hit = selected.map((id) => editor.getShape(id)).find((s) => shapeKind(s) === pick.kind && fileSrc(editor, s))
    if (selected.length && !hit) return
    actionPickAtom.set(null)
    try {
      if (hit) fillSource(editor, pick.host, pick.key, fileSrc(editor, hit))
    } catch (e) {
      onError(errorText(e))
    }
    editor.select(pick.host)
  }, [pick, selected])

  if (!pick) return null
  return (
    <div className="ca-bar ca-toolbar ca-pickbar" onPointerDown={(e) => e.stopPropagation()}>
      <span>{t(`customActions.pick.${pick.kind}`)}</span>
      <button type="button" className="ca-bar__btn" onClick={() => { actionPickAtom.set(null); editor.select(pick.host) }}>{t('common.cancel')}</button>
    </div>
  )
}

export function MediaThumb({ src, kind }: { src: string; kind: MediaKind }) {
  if (kind === 'image') return <img src={src} alt="" />
  if (kind === 'video') return <video src={src} muted preload="metadata" />
  return <span className="ca-gen__refaudio ca-icon">{Icons[ICON[kind]]}</span>
}

export function MediaPick({ host, input, src, swaps, onError }: { host: TLShapeId; input: ActionInput; src?: string; swaps?: boolean; onError: (msg: string) => void }) {
  const editor = useEditor()
  const kind = input.kind as MediaKind
  const [view, setView] = useState<'menu' | 'assets' | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const set = (next: string | null) => fillSource(editor, host, input.key, next)
  const upload = async (f: File | undefined) => { if (f) set(viewUrl(await uploadImage(f, f.name))) }
  if (src && !swaps) {
    return (
      <span className="ca-gen__ref" title={input.label}>
        <MediaThumb src={src} kind={kind} />
        <span className="ca-gen__refmode">{input.label}</span>
        <button type="button" title={t('common.remove')} onClick={() => set(null)}>{Icons.close}</button>
      </span>
    )
  }
  return (
    <>
      <Popover
        open={!!view}
        onOpenChange={(o) => setView(o ? 'menu' : null)}
        contentKey={view ?? ''}
        trigger={({ toggle }) => (
          <button type="button" className="ca-gen__refadd" data-missing={input.required || undefined} title={input.label} onClick={toggle}>
            {src ? <MediaThumb src={src} kind={kind} /> : <span className="ca-icon">{Icons[ICON[kind]]}</span>}<span>{input.label}</span>
          </button>
        )}
      >
        {view === 'assets' ? (
          <div className="ca-menu ca-assets-pop"><AssetGrid only={kind === 'video' ? 'video' : 'image'} onPick={(item) => { setView(null); set(item.src) }} /></div>
        ) : (
          <div className="ca-menu">
            <button type="button" className="ca-menu__item" onClick={() => { setView(null); file.current?.click() }}>
              <span className="ca-icon">{Icons.upload}</span><span className="ca-menu__grow">{t('genPanel.uploadFile')}</span>
            </button>
            {(kind === 'image' || kind === 'video') && (
              <button type="button" className="ca-menu__item" onClick={() => setView('assets')}>
                <span className="ca-icon">{Icons.files}</span><span className="ca-menu__grow">{t('genPanel.chooseFromAssets')}</span><span className="ca-icon">{Icons.next}</span>
              </button>
            )}
            <button type="button" className="ca-menu__item" onClick={() => { setView(null); actionPickAtom.set({ host, key: input.key, kind }) }}>
              <span className="ca-icon">{Icons.select}</span><span className="ca-menu__grow">{t('genPanel.chooseFromCanvas')}</span>
            </button>
          </div>
        )}
      </Popover>
      <input ref={file} type="file" accept={ACCEPT[kind]} hidden onChange={(e) => { void upload(e.target.files?.[0]).catch((err) => onError(errorText(err))); e.target.value = '' }} />
    </>
  )
}
