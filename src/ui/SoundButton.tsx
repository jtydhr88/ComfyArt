import { atom, useValue, type TLAssetId, type TLShapeId, type TLVideoShape } from 'tldraw'

import { t } from '../i18n'
import { hasAudio, soundingAfter, type AudioProbe } from '../videoSound'
import { Icons } from './icons'

export const soundingAtom = atom<TLShapeId | null>('sounding video', null)
const audibleAtom = atom<ReadonlySet<TLAssetId>>('videos with audio', new Set())

export const setSounding = (id: TLShapeId, on: boolean) => soundingAtom.update((current) => soundingAfter(current, id, on))

export function noteAudio(asset: TLAssetId | null, video: HTMLVideoElement & AudioProbe) {
  if (asset && !audibleAtom.get().has(asset) && hasAudio(video)) audibleAtom.update((s) => new Set(s).add(asset))
}

export function SoundButton({ shape }: { shape: TLVideoShape }) {
  const { assetId } = shape.props
  const on = useValue('video sounding', () => soundingAtom.get() === shape.id, [shape.id])
  const audible = useValue('video audible', () => !!assetId && audibleAtom.get().has(assetId), [assetId])
  if (!audible) return null
  const label = on ? t('videoToolbar.mute') : t('videoToolbar.playSound')
  return (
    <button type="button" className="ca-bar__btn ca-bar__btn--icon" title={label} aria-label={label} onPointerDown={(e) => e.stopPropagation()} onClick={() => setSounding(shape.id, !on)}>
      <span className="ca-icon">{on ? Icons.sound : Icons.soundOff}</span>
    </button>
  )
}
