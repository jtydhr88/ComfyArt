import { createShapeId, type Editor, type TLAsset, type TLContent, type TLImageShape, type VecLike } from 'tldraw'

import { hasClipboardApi, writeByEvent } from './clipboard'
import { assetsIn, decodeContent, encodeContent } from './clipboardData'
import { refFromUrl } from './comfy'
import { assetOf, toMedia } from './jobs'
import { readLocal, writeLocal } from './localPrefs'
import { reportError, reportSuccess } from './ui/ErrorToasts'
import { t } from './i18n'

const KEY = 'comfyart.clipboard'
const IMAGE_LONG = 512

let unsaved: string | null = null
let menuPoint: VecLike | undefined

function remember(html: string) {
  writeLocal(KEY, html)
  unsaved = readLocal(KEY) === html ? null : html
}

function flavors(html: string, text: string): Record<string, string> {
  return { 'text/html': html, 'text/plain': text || ' ' }
}

function selectionData(editor: Editor): Record<string, string> | null {
  const ids = editor.getSelectedShapeIds()
  const content = ids.length ? editor.getContentFromCurrentPage(ids) : undefined
  if (!content) return null
  const text = content.shapes.map((s) => editor.getShapeUtil(s).getText(s)).filter(Boolean).join(' ')
  return flavors(encodeContent(content), text)
}

function cutSelection(editor: Editor) {
  editor.markHistoryStoppingPoint('cut')
  editor.deleteShapes(editor.getSelectedShapeIds())
}

const isField = (el: Element | null) => !!el && (/^(input|textarea|select)$/i.test(el.tagName) || (el as HTMLElement).isContentEditable)

function pageTextSelected(editor: Editor): boolean {
  const selection = editor.getContainer().ownerDocument.getSelection()
  if (!selection || selection.isCollapsed || !selection.toString()) return false
  return !editor.getContainer().querySelector('.tl-canvas')?.contains(selection.anchorNode)
}

/** Menu copy and cut without navigator.clipboard. */
export function copySelection(editor: Editor, cut = false) {
  const data = selectionData(editor)
  if (!data) return
  if (!writeByEvent(data)) return void reportError(t('clipboard.copyFailed'))
  remember(data['text/html'])
  if (cut) cutSelection(editor)
}

/** Menu paste without navigator.clipboard: the page cannot read the clipboard, so it pastes the last canvas copy. */
export function pasteLast(editor: Editor, atMenu: boolean) {
  const content = decodeContent(unsaved ?? readLocal(KEY) ?? '')
  if (!content) return void reportError(t('clipboard.pasteWithKeys'))
  editor.markHistoryStoppingPoint('paste')
  void editor.putExternalContent({ type: 'tldraw', content, point: atMenu ? menuPoint : undefined })
}

/** The images and videos in copied canvas content. */
export function pastedMedia(data: DataTransfer): TLAsset[] {
  const html = data.getData('text/html')
  if (!html.includes('data-tldraw')) return []
  const json = new DOMParser().parseFromString(html, 'text/html').querySelector('[data-tldraw]')?.textContent ?? ''
  return assetsIn(json).filter((a) => a.type === 'image' || a.type === 'video')
}

export async function copyImage(editor: Editor, src: string, name: string, size?: { w: number; h: number }) {
  const ref = refFromUrl(src)
  const media = size ? { ref, src, ...size, kind: 'image' as const } : await toMedia(ref, 'image')
  const asset = assetOf(media, name)
  const w = Math.min(media.w, IMAGE_LONG)
  const shape = {
    id: createShapeId(), typeName: 'shape', type: 'image', x: 0, y: 0, rotation: 0, index: 'a1', parentId: editor.getCurrentPageId(), isLocked: false, opacity: 1, meta: {},
    props: { ...editor.getShapeUtil<TLImageShape>('image').getDefaultProps(), assetId: asset.id, w, h: w * media.h / media.w },
  } as unknown as TLImageShape
  const content: TLContent = { schema: editor.store.schema.serialize(), shapes: [shape], rootShapeIds: [shape.id], bindings: [], assets: [asset] }
  const data = flavors(encodeContent(content), '')
  if (hasClipboardApi()) return writeImage(src, data['text/html'])
  if (!writeByEvent(data)) throw new Error(t('clipboard.copyFailed'))
  remember(data['text/html'])
  reportSuccess(t('clipboard.copiedInside'))
}

async function writeImage(src: string, html: string) {
  const blob = await (await fetch(src)).blob()
  const png = blob.type === 'image/png' ? blob : await new Promise<Blob>((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      c.getContext('2d')!.drawImage(img, 0, 0)
      URL.revokeObjectURL(img.src)
      c.toBlob((b) => (b ? resolve(b) : reject(new Error(t('clipboard.copyFailed')))), 'image/png')
    }
    img.onerror = () => reject(new Error(t('clipboard.copyFailed')))
    img.src = URL.createObjectURL(blob)
  })
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png, 'text/html': new Blob([html], { type: 'text/html' }) })])
}

export function registerClipboard(editor: Editor) {
  const doc = editor.getContainer().ownerDocument
  const canvas = editor.getContainer()
  const onCopy = (e: ClipboardEvent) => {
    if (isField(doc.activeElement)) return
    // tldraw copies its selected shapes on every copy event of the page, even over selected chat text.
    if (pageTextSelected(editor)) return e.stopImmediatePropagation()
    if (hasClipboardApi() || !e.clipboardData) return
    if (!editor.getIsFocused() || editor.getEditingShapeId() !== null || editor.menus.hasAnyOpenMenus()) return
    const data = selectionData(editor)
    if (!data) return
    e.preventDefault()
    e.stopImmediatePropagation()
    for (const [type, value] of Object.entries(data)) e.clipboardData.setData(type, value)
    remember(data['text/html'])
    if (e.type === 'cut') cutSelection(editor)
  }
  const onPointerDown = (e: PointerEvent) => {
    if ((e.target as Element).closest?.('.tl-canvas') && pageTextSelected(editor)) doc.getSelection()?.removeAllRanges()
  }
  const onContextMenu = (e: MouseEvent) => { menuPoint = editor.screenToPage({ x: e.clientX, y: e.clientY }) }
  doc.addEventListener('copy', onCopy, true)
  doc.addEventListener('cut', onCopy, true)
  canvas.addEventListener('pointerdown', onPointerDown, true)
  canvas.addEventListener('contextmenu', onContextMenu, true)
  return () => {
    doc.removeEventListener('copy', onCopy, true)
    doc.removeEventListener('cut', onCopy, true)
    canvas.removeEventListener('pointerdown', onPointerDown, true)
    canvas.removeEventListener('contextmenu', onContextMenu, true)
  }
}
