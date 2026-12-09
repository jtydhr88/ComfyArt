import { approximately, AssetRecordType, canonicalizeRotation, HALF_PI, type Editor, type JsonObject, type TLAssetId, type TLImageShape, type TLShapeId } from 'tldraw'

import { loadImage, type Adjust } from './adjust'
import { uploadImage, viewUrl } from './comfy'
import { canvasBlob } from './canvasBlob'

export interface Adjusted { source: TLAssetId; adjust: Adjust }

function assetOf(editor: Editor, shape: TLImageShape) {
  const asset = shape.props.assetId ? editor.getAsset(shape.props.assetId) : null
  return asset?.type === 'image' && asset.props.src ? asset : null
}

export function originalOf(shape: TLImageShape): string | null {
  return (shape.meta.original as string | undefined) ?? null
}

export const adjustedOf = (shape: TLImageShape) => (shape.meta.adjusted as Adjusted | undefined) ?? null

export function sourceAsset(editor: Editor, shape: TLImageShape) {
  const id = adjustedOf(shape)?.source
  const source = id ? editor.getAsset(id) : null
  return source?.type === 'image' && source.props.src ? source : assetOf(editor, shape)
}

async function uploadCanvas(canvas: HTMLCanvasElement, name: string) {
  return viewUrl(await uploadImage(await canvasBlob(canvas), `${name || 'image'}.png`.replace(/(\.png)+$/, '.png')))
}

function createAsset(editor: Editor, src: string, w: number, h: number, name: string) {
  const assetId = AssetRecordType.createId()
  editor.createAssets([{ id: assetId, typeName: 'asset', type: 'image', props: { name, src, w, h, mimeType: 'image/png', isAnimated: false }, meta: {} }])
  return assetId
}

function setSource(editor: Editor, shape: TLImageShape, src: string, w: number, h: number, name: string, original: string | null) {
  const assetId = createAsset(editor, src, w, h, name)
  editor.updateShape<TLImageShape>({ id: shape.id, type: 'image', props: { assetId, crop: null }, meta: { ...shape.meta, adjusted: null, original } })
}

export async function replacePixels(editor: Editor, shape: TLImageShape, canvas: HTMLCanvasElement) {
  const asset = assetOf(editor, shape)
  if (!asset) return
  const src = await uploadCanvas(canvas, asset.props.name)
  const current = editor.getShape<TLImageShape>(shape.id) ?? shape
  setSource(editor, current, src, canvas.width, canvas.height, asset.props.name, originalOf(current) ?? asset.props.src)
}

export async function applyAdjust(editor: Editor, shape: TLImageShape, adjust: Adjust | null, render: () => HTMLCanvasElement) {
  const source = sourceAsset(editor, shape)
  if (!source) return
  if (!adjust) {
    editor.updateShape<TLImageShape>({ id: shape.id, type: 'image', props: { assetId: source.id }, meta: { ...shape.meta, adjusted: null } })
    return
  }
  const canvas = render()
  const src = await uploadCanvas(canvas, source.props.name)
  const current = editor.getShape<TLImageShape>(shape.id) ?? shape
  const assetId = createAsset(editor, src, canvas.width, canvas.height, source.props.name)
  editor.updateShape<TLImageShape>({ id: shape.id, type: 'image', props: { assetId }, meta: { ...current.meta, adjusted: { source: source.id, adjust } as unknown as JsonObject } })
}

export function quarterTurned(editor: Editor, id: TLShapeId) {
  const r = canonicalizeRotation(editor.getShape(id)?.rotation ?? 0) % HALF_PI
  return approximately(r, 0) || approximately(r, HALF_PI)
}

export async function bakeImage(editor: Editor, id: TLShapeId) {
  const shape = editor.getShape<TLImageShape>(id)
  const asset = shape?.type === 'image' ? assetOf(editor, shape) : null
  if (!shape || !asset || asset.props.mimeType === 'image/svg+xml' || asset.props.isAnimated) return
  const { crop, flipX, flipY } = shape.props
  if (crop?.isCircle) return
  const [x0, y0, x1, y1] = crop ? [crop.topLeft.x, crop.topLeft.y, crop.bottomRight.x, crop.bottomRight.y] : [0, 0, 1, 1]
  const turns = Math.round(shape.rotation / HALF_PI)
  const rotation = approximately(shape.rotation, turns * HALF_PI) ? (((turns % 4) + 4) % 4) * HALF_PI : shape.rotation
  if (!flipX && !flipY && !rotation && !x0 && !y0 && x1 === 1 && y1 === 1) return
  const img = await loadImage(asset.props.src!)
  const [u0, u1] = flipX ? [1 - x1, 1 - x0] : [x0, x1]
  const [v0, v1] = flipY ? [1 - y1, 1 - y0] : [y0, y1]
  const [sx, sy, sw, sh] = [Math.round(u0 * img.naturalWidth), Math.round(v0 * img.naturalHeight), (u1 - u0) * img.naturalWidth, (v1 - v0) * img.naturalHeight]
  const [cos, sin] = [Math.abs(Math.cos(rotation)), Math.abs(Math.sin(rotation))]
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sw * cos + sh * sin))
  canvas.height = Math.max(1, Math.round(sw * sin + sh * cos))
  const ctx = canvas.getContext('2d')!
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate(rotation)
  ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1)
  ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh)
  const unchanged = () => {
    const current = editor.getShape<TLImageShape>(id)
    return !current || current.props !== shape.props || current.rotation !== shape.rotation ? null : current
  }
  if (!unchanged()) return
  const src = await uploadCanvas(canvas, asset.props.name)
  const current = unchanged()
  if (!current) return
  const { w, h } = current.props
  const [bw, bh] = [w * cos + h * sin, w * sin + h * cos]
  const c = editor.getPointInParentSpace(current, editor.getShapePageBounds(current)!.center)
  const assetId = createAsset(editor, src, canvas.width, canvas.height, asset.props.name)
  editor.updateShape<TLImageShape>({
    id, type: 'image', x: c.x - bw / 2, y: c.y - bh / 2, rotation: 0,
    props: { assetId, w: bw, h: bh, crop: null, flipX: false, flipY: false },
    meta: { ...current.meta, adjusted: null, original: originalOf(current) ?? sourceAsset(editor, current)?.props.src ?? asset.props.src },
  })
}

export function restoreOriginal(editor: Editor, shape: TLImageShape) {
  const src = originalOf(shape)
  const asset = assetOf(editor, shape)
  if (!src || !asset) return
  const img = new Image()
  img.onload = () => {
    const current = editor.getShape<TLImageShape>(shape.id)
    if (!current) return
    const { w } = current.props
    const h = w * img.naturalHeight / img.naturalWidth
    const c = editor.getPointInParentSpace(current, editor.getShapePageBounds(current)!.center)
    editor.run(() => {
      setSource(editor, current, src, img.naturalWidth, img.naturalHeight, asset.props.name, null)
      editor.updateShape<TLImageShape>({ id: current.id, type: 'image', x: c.x - w / 2, y: c.y - h / 2, rotation: 0, props: { w, h, flipX: false, flipY: false } })
    })
  }
  img.src = src
}
