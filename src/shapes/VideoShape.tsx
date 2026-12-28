import { useEffect, useRef } from 'react'
import { atom, HTMLContainer, useEditor, useImageOrVideoAsset, useIsEditing, useValue, VideoShapeUtil, type TLShapeId, type TLVideoShape } from 'tldraw'

import { isViewUrl, thumbSize, thumbUrl } from '../comfy'
import type { Film } from '../actionkit/film'
import { noteAudio, setSounding, SoundButton, soundingAtom } from '../ui/SoundButton'
import { MissingSource, useSourceState } from './missingSource'

const SOUND_MIN = 80

export const previewedAtom = atom<TLShapeId | null>('previewed video', null)

export class HoverVideoShapeUtil extends VideoShapeUtil {
  override component(shape: TLVideoShape) {
    return <HoverVideo shape={shape} />
  }
}

function HoverVideo({ shape }: { shape: TLVideoShape }) {
  const editor = useEditor()
  const video = useRef<HTMLVideoElement>(null)
  const editing = useIsEditing(shape.id)
  const hovered = useValue('video hovered', () => editor.getHoveredShapeId() === shape.id, [editor, shape.id])
  const previewed = useValue('video previewed', () => previewedAtom.get() === shape.id, [shape.id])
  const sounding = useValue('video sounding', () => soundingAtom.get() === shape.id, [shape.id])
  const roomy = useValue('video fits a button', () => Math.min(shape.props.w, shape.props.h) * editor.getEfficientZoomLevel() >= SOUND_MIN, [editor, shape.props.w, shape.props.h])
  const size = useValue('video poster size', () => thumbSize(shape.props.w * editor.getEfficientZoomLevel() * editor.getInstanceState().devicePixelRatio) ?? 1024, [editor, shape.props.w])
  const { url } = useImageOrVideoAsset({ shapeId: shape.id, assetId: shape.props.assetId, width: shape.props.w })
  const playing = hovered || editing
  const poster = url && isViewUrl(url) ? thumbUrl(url, size, (shape.meta.film as Partial<Film> | undefined)?.poster) : undefined
  const source = useSourceState(url, poster)

  useEffect(() => {
    const v = video.current
    if (!v) return
    if (playing) v.play().catch(() => {})
    else v.pause()
  }, [playing, url])

  return (
    <HTMLContainer id={shape.id}>
      <div className="tl-counter-scaled">
        <div className="tl-video-container">
          {source === 'missing' && <MissingSource />}
          {url && source !== 'missing' && (
            <video
              ref={video}
              key={url}
              className="tl-video"
              src={url}
              poster={source === 'ok' ? poster : undefined}
              width="100%"
              height="100%"
              draggable={false}
              playsInline
              muted={!sounding}
              loop
              preload={source === 'ok' ? 'none' : 'metadata'}
              disableRemotePlayback
              disablePictureInPicture
              controls={editing}
              onTimeUpdate={(e) => noteAudio(shape.props.assetId, e.currentTarget)}
              onVolumeChange={(e) => setSounding(shape.id, !e.currentTarget.muted)}
              style={{ pointerEvents: editing ? 'all' : undefined, visibility: previewed ? 'hidden' : undefined }}
              aria-label={shape.props.altText}
            />
          )}
          {hovered && !editing && !previewed && roomy && source !== 'missing' && <div className="ca-video-sound"><SoundButton shape={shape} /></div>}
        </div>
      </div>
    </HTMLContainer>
  )
}
