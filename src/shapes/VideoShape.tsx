import { useEffect, useRef, useState } from 'react'
import { HTMLContainer, useEditor, useImageOrVideoAsset, useIsEditing, useValue, VideoShapeUtil, type TLVideoShape } from 'tldraw'

import { isViewUrl, thumbSize, thumbUrl } from '../comfy'
import { t } from '../i18n'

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
  const size = useValue('video poster size', () => thumbSize(shape.props.w * editor.getEfficientZoomLevel() * editor.getInstanceState().devicePixelRatio) ?? 1024, [shape.props.w])
  const { url } = useImageOrVideoAsset({ shapeId: shape.id, assetId: shape.props.assetId, width: shape.props.w })
  // Hover or double-click: both show the browser's native player controls (play/pause,
  // time, volume, seek bar, fullscreen, more) exactly like a Save Video node preview.
  const active = hovered || editing
  const [missing, setMissing] = useState(false)
  const [posterOk, setPosterOk] = useState(true)
  const poster = url && isViewUrl(url) ? thumbUrl(url, size) : undefined

  // The file behind /api/view may have been moved or deleted. With preload="none"
  // a 404 would otherwise leave a silent black card with native controls on top.
  useEffect(() => {
    setMissing(false)
    setPosterOk(true)
    if (!url || !isViewUrl(url)) return
    let live = true
    fetch(url, { method: 'HEAD' })
      .then((r) => { if (live) setMissing(!r.ok) })
      .catch(() => { if (live) setMissing(true) })
    return () => { live = false }
  }, [url])

  // If the server-side poster fails, let the browser decode the first frame instead
  // of showing a black card for a video that is actually still there.
  useEffect(() => {
    setPosterOk(true)
    if (!poster) return
    let live = true
    const img = new Image()
    img.onload = () => { if (live) setPosterOk(true) }
    img.onerror = () => { if (live) setPosterOk(false) }
    img.src = poster
    return () => { live = false }
  }, [poster])

  useEffect(() => {
    const v = video.current
    if (!v) return
    if (active) {
      // A hover is not a user gesture, so browsers may refuse unmuted autoplay. Fall
      // back to muted playback; the native volume control lets the user turn sound on.
      v.play().catch(() => {
        if (!v.muted) {
          v.muted = true
          v.play().catch(() => {})
        }
      })
      return
    }
    v.pause()
    // Keep the current frame: once the user has scrubbed or paused with the native
    // controls, leaving the shape must not throw that position away.
  }, [active, url])

  return (
    <HTMLContainer id={shape.id}>
      <div className="tl-counter-scaled">
        <div className="tl-video-container">
          {url && !missing && (
            <video
              ref={video}
              key={url}
              className="tl-video"
              src={url}
              poster={posterOk ? poster : undefined}
              width="100%"
              height="100%"
              draggable={false}
              playsInline
              loop
              preload={posterOk ? 'none' : 'metadata'}
              disableRemotePlayback
              disablePictureInPicture
              controls={active}
              style={active ? { pointerEvents: 'all' } : undefined}
              aria-label={shape.props.altText}
            />
          )}
          {missing && (
            <div className="ca-video-missing" role="status">
              <span className="ca-video-missing__mark">!</span>
              <span className="ca-video-missing__title">{t('video.sourceMissing')}</span>
              <span className="ca-video-missing__hint">{t('video.sourceMissingHint')}</span>
            </div>
          )}
        </div>
      </div>
    </HTMLContainer>
  )
}
