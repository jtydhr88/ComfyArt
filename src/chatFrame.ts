import { createShapeId, type Editor, type JsonObject, type TLFrameShape, type TLShape, type TLShapeId } from 'tldraw'

import { chatsAtom } from './bot'
import { agentAsked, follow } from './follow'
import { boxesIn, roomInFrame } from './frameLayout'
import { fileSrc, freeSpot } from './jobs'
import { CHAT_FRAME, chatFrameSpot, PAD } from './placement'
import { TEXT, type TextShape } from './shapes/TextShape'
import { onComfyEvent } from './ws'
import { t } from './i18n'

const FRAME_W = 1200
const FRAME_H = 800
const CLEAR_FILL = '#00000000'

const frames = (editor: Editor, anyPage = false) => (anyPage ? editor.store.query.records('shape').get() : editor.getCurrentPageShapes()).filter((s): s is TLFrameShape => s.type === 'frame')

export const chatFramesOf = (editor: Editor, chatId: string) => frames(editor, true).filter((f) => f.meta.chatId === chatId)

const chatTitle = (chatId: string) => chatsAtom.get().find((c) => c.id === chatId)?.title || t('chatFrame.untitled')

function createFrame(editor: Editor, name: string, meta: JsonObject, w: number, h: number, [x, y]: [number, number]): TLFrameShape {
  const id = createShapeId()
  editor.createShape<TLFrameShape>({ id, type: 'frame', x, y, props: { w, h, name }, meta: { layout: 'auto', wMode: 'hug', hMode: 'hug', ...meta } })
  return editor.getShape<TLFrameShape>(id)!
}

function createChatFrame(editor: Editor, id: TLShapeId, chatId: string, w: number, h: number): TLFrameShape {
  const at = chatFrameSpot(editor.getViewportPageBounds(), boxesIn(editor, editor.getCurrentPageId(), id), w + 2 * PAD, h + 2 * PAD)
  return createFrame(editor, chatTitle(chatId), { chatId, style: { fill: CLEAR_FILL } }, CHAT_FRAME, CHAT_FRAME, at)
}

export function placeInChatFrame(editor: Editor, id: TLShapeId, chatId: string) {
  const { w, h } = editor.getShapePageBounds(id)!
  const frame = chatFramesOf(editor, chatId).find((f) => {
    const b = editor.getShapePageBounds(f.id)!
    return roomInFrame(editor, f, [[w, h]], [b.x, b.maxY], id)
  }) ?? createChatFrame(editor, id, chatId, w, h)
  editor.reparentShapes([id], frame.id)
  const shape = editor.getShape(id)!
  editor.updateShape({ id, type: shape.type, x: 0, y: frame.props.h })
  follow(editor, [id], true)
}

export function locateChatFrame(editor: Editor, chatId: string) {
  const all = chatFramesOf(editor, chatId)
  if (!all.length) return
  const here = () => all.filter((f) => editor.getAncestorPageId(f) === editor.getCurrentPageId()).map((f) => f.id)
  if (!here().length) editor.setCurrentPage(editor.getAncestorPageId(all[0])!)
  editor.select(...here())
  editor.zoomToSelection({ animation: { duration: 200 } })
}

export const refFrameOf = (editor: Editor) => frames(editor).find((f) => f.meta.refFrame) ?? null

export function createRefFrame(editor: Editor): TLFrameShape {
  const frame = createFrame(editor, t('chatFrame.refFrame'), { refFrame: true }, FRAME_W, FRAME_H, freeSpot(editor, FRAME_W, FRAME_H))
  editor.select(frame.id)
  editor.zoomToSelectionIfOffscreen(64, { animation: { duration: 200 } })
  return frame
}

export function refFrameContents(editor: Editor, frame: TLFrameShape) {
  const shapes = editor.getSortedChildIdsForParent(frame.id).map((id) => editor.getShape(id)).filter((s): s is TLShape => !!s)
  return {
    media: shapes.filter((s) => fileSrc(editor, s)),
    notes: shapes.filter((s): s is TextShape => s.type === TEXT).map((s) => s.props.text.trim()).filter(Boolean),
  }
}

export const refLinkedOf = (editor: Editor) => !!editor.getDocumentSettings().meta.refLinked

export function setRefLinked(editor: Editor, linked: boolean) {
  const doc = editor.getDocumentSettings()
  editor.updateDocumentSettings({ meta: { ...doc.meta, refLinked: linked } })
}

export function startChatFrames(editor: Editor) {
  return onComfyEvent('comfyart-bot', (e: { event: string; chat_id: string; title?: string }) => {
    if (e.event === 'turn_start') agentAsked()
    if (e.event !== 'turn_done' || !e.title) return
    const name = e.title
    editor.updateShapes<TLFrameShape>(chatFramesOf(editor, e.chat_id).filter((f) => f.props.name === t('chatFrame.untitled')).map((f) => ({ id: f.id, type: 'frame', props: { name } })))
  })
}
