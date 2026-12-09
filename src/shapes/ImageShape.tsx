import type { ReactNode } from 'react'
import { HTMLContainer, ImageShapeUtil, useImageOrVideoAsset, type SvgExportContext, type TLImageShape } from 'tldraw'

import { effectsOf } from '../ui/AdjustPanel'
import { effectPad } from '../ui/Effects'
import { MissingSource, useSourceState } from './missingSource'

export class SourceImageShapeUtil extends ImageShapeUtil {
  override component(shape: TLImageShape) {
    return <SourceImage shape={shape}>{super.component(shape)}</SourceImage>
  }

  override isExportBoundsContainer(shape?: TLImageShape) {
    return !(shape && effectPad(shape)) && super.isExportBoundsContainer()
  }

  override async toSvg(shape: TLImageShape, ctx: SvgExportContext) {
    const svg = await super.toSvg(shape, ctx)
    const { shadow, blur } = effectsOf(shape)
    if (!svg || (!shadow && !blur)) return svg
    const id = `ca-fx-${shape.id.replace(/\W/g, '_')}`
    const pad = effectPad(shape)
    return (
      <>
        <defs>
          <filter id={id} filterUnits="userSpaceOnUse" x={-pad} y={-pad} width={shape.props.w + pad * 2} height={shape.props.h + pad * 2}>
            {shadow && <feDropShadow dx={shadow.x} dy={shadow.y} stdDeviation={shadow.blur / 2} floodColor={shadow.color.slice(0, 7)} floodOpacity={parseInt(shadow.color.slice(7, 9) || 'ff', 16) / 255} />}
            {blur > 0 && <feGaussianBlur stdDeviation={blur} />}
          </filter>
        </defs>
        <g filter={`url(#${id})`}>{svg}</g>
      </>
    )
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
