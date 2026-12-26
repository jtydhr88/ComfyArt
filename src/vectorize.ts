import type { Editor, TLImageShape } from 'tldraw'

import { loadImage } from './adjust'
import { api, promptHistory, uploadImage, viewUrl } from './comfy'
import { follow } from './follow'
import { defaultPlacer, placeMedia, registerPlacer, spotBeside } from './jobs'
import { t } from './i18n'
import { onComfyEvent } from './ws'

const RASTER_STEP = 512
const RASTER_MAX = 4096
const rasters = new Map<string, Promise<string>>()
const capped = new Map<string, string>()

onComfyEvent('progress', (d: { prompt_id?: string; node?: string; value?: number; max?: number }) => {
  if (!d?.prompt_id || !d.node || !d.max || Number(d.value) < d.max) return
  capped.set(d.prompt_id, d.node)
  if (capped.size > 50) capped.delete(capped.keys().next().value!)
})

registerPlacer('svg', async (editor, holder, media, job, onError) => {
  const node = capped.get(job.id)
  capped.delete(job.id)
  const placed = await defaultPlacer(editor, holder, media, job, onError)
  if (node && (await promptHistory(job.id))?.prompt?.[2]?.[node]?.class_type === 'UnlimitedSVGImageToSVG') onError(t('vectorize.truncated'))
  return placed
})

export function svgRaster(src: string, w: number, h: number, scale: number): Promise<string> {
  const px = Math.min(RASTER_MAX, RASTER_STEP * 2 ** Math.max(0, Math.ceil(Math.log2(Math.max(w, h) * scale / RASTER_STEP))))
  const key = `${src}|${px}`
  if (!rasters.has(key)) {
    rasters.set(key, loadImage(src).then((img) => {
      const k = px / Math.max(w, h)
      const c = document.createElement('canvas')
      c.width = Math.round(w * k)
      c.height = Math.round(h * k)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      return new Promise<string>((resolve) => c.toBlob((b) => resolve(b ? URL.createObjectURL(b) : src), 'image/png'))
    }).catch(() => src))
  }
  return rasters.get(key)!
}

export async function vectorize(editor: Editor, shape: TLImageShape) {
  const asset = shape.props.assetId ? editor.getAsset(shape.props.assetId) : null
  if (asset?.type !== 'image' || !asset.props.src) return
  const img = await loadImage(asset.props.src)
  const c = document.createElement('canvas')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  c.getContext('2d')!.drawImage(img, 0, 0)
  const png = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'))
  const res = await api('/comfyart/vectorize', { method: 'POST', body: png })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Vectorize failed: ${res.status}`)
  const svg = await res.text()
  const name = `${(asset.props.name || 'image').replace(/\.\w+$/, '')}.svg`
  const ref = await uploadImage(new Blob([svg], { type: 'image/svg+xml' }), name)
  const b = editor.getShapePageBounds(shape)!
  const { x, y, parentId } = spotBeside(editor, shape, b.w, b.w * c.height / c.width)
  const id = placeMedia(editor, { ref, src: viewUrl(ref), w: c.width, h: c.height, kind: 'image' }, t('vectorize.vector', asset.props.name), x, y, b.w, parentId)
  editor.updateShape({ id, type: 'image', meta: { beside: shape.id } })
  editor.select(id)
  follow(editor, [id])
  return id
}
