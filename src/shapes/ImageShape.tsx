import type { ReactNode } from 'react'
import { HTMLContainer, ImageShapeUtil, useImageOrVideoAsset, type TLImageShape } from 'tldraw'

import { MissingSource, useSourceState } from './missingSource'

export class SourceImageShapeUtil extends ImageShapeUtil {
  override component(shape: TLImageShape) {
    return <SourceImage shape={shape}>{super.component(shape)}</SourceImage>
  }
}

function SourceImage({ shape, children }: { shape: TLImageShape; children: ReactNode }) {
  const { asset, url } = useImageOrVideoAsset({ shapeId: shape.id, assetId: shape.props.assetId, width: shape.props.w })
  const missing = useSourceState(asset?.type === 'image' ? asset.props.src : null, url) === 'missing'
  return (
    <>
      {children}
      {missing && <HTMLContainer><div className="tl-counter-scaled"><MissingSource /></div></HTMLContainer>}
    </>
  )
}
