import { useEditor, useValue, type TLShapeId } from 'tldraw'

import { targetSize } from '../generate'
import { GENERATOR } from '../shapes/GeneratorShape'
import { isVideo, MOTION } from '../models'
import { Icons } from './icons'
import { useSelectionRect } from './selection'
import { t } from '../i18n'

const LIFT = 22

export function SelectionLabel() {
  const editor = useEditor()
  const rect = useSelectionRect()
  const info = useValue('selection label', () => {
    const shape = editor.getOnlySelectedShape()
    if (!shape) return null
    if (shape.type === 'image' || shape.type === 'video') {
      const asset = shape.props.assetId ? editor.getAsset(shape.props.assetId) : null
      if (asset?.type !== shape.type) return null
      return { name: asset.props.name || (shape.type === 'video' ? t('common.video') : t('common.image')), size: `${asset.props.w} × ${asset.props.h}`, video: shape.type === 'video' }
    }
    if (shape.type === GENERATOR) {
      const [w, h] = targetSize(shape.props)
      const video = isVideo(shape.props.workflow)
      return { name: shape.props.workflow === MOTION ? t('motion.title') : video ? t('selectionLabel.videoGenerator') : t('selectionLabel.imageGenerator'), size: `${w} × ${h}`, video }
    }
    return null
  }, [editor])
  const underHeading = useValue('under frame heading', () => {
    const shape = editor.getOnlySelectedShape()
    const frame = shape && editor.getShape(shape.parentId as TLShapeId)
    if (!shape || frame?.type !== 'frame') return false
    return (editor.getShapePageBounds(shape)!.minY - editor.getShapePageBounds(frame)!.minY) * editor.getZoomLevel() < LIFT
  }, [editor])
  if (!rect || !info) return null
  return (
    <div className="ca-label" style={{ left: rect.l, top: rect.t - LIFT - (underHeading ? LIFT : 0), width: rect.r - rect.l }}>
      <span className="ca-label__icon">{info.video ? Icons.video : Icons.image}</span>
      <span className="ca-label__name">{info.name}</span>
      <span className="ca-label__size">{info.size}</span>
    </div>
  )
}
