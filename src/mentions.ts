import type { RefKind } from './comfy'

export type MentionStyle = 'natural' | 'minimax_tags' | 'qwen_tags' | 'flux3_tags'
export type RefSlots = Record<RefKind, string[]>

export const REF_KINDS: RefKind[] = ['image', 'video', 'audio']

export const MENTION_RE = /@(image|video|audio)_(\d+)(?![0-9a-zA-Z_-])/g

const RAW_RE = /[@＠](图片|图像|图|视频|音频|image|video|audio)[\s#＃_]*([0-9０-９]+)(?![0-9０-９a-zA-Z_-])/giu
const RAW_KIND: Record<string, RefKind> = { 图片: 'image', 图像: 'image', 图: 'image', image: 'image', 视频: 'video', video: 'video', 音频: 'audio', audio: 'audio' }

export function normalizeMentions(text: string): string {
  return text.replace(RAW_RE, (_m, word: string, digits: string) => `@${RAW_KIND[word.toLowerCase()]}_${Number(digits.replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10)))}`)
}

const SLOT_COLORS = ['#60A5FA', '#FB923C', '#4ADE80', '#F472B6', '#A78BFA', '#22D3EE', '#FACC15', '#F87171']

export const slotColor = (n: number) => SLOT_COLORS[(n - 1) % SLOT_COLORS.length]

const MINIMAX_TAGS: Record<RefKind, string> = { image: 'Picture', video: 'Video', audio: 'Audio' }

function tagOf(style: MentionStyle, kind: RefKind, n: number, slots: RefSlots, natural: (kind: RefKind, n: number) => string) {
  if (style === 'minimax_tags') return `<${MINIMAX_TAGS[kind]} ${kind === 'audio' ? n + slots.video.length : n}>`
  if (style === 'qwen_tags' && kind === 'image') return `<image${n}>`
  if (style === 'flux3_tags' && kind === 'image') return `<ref_image_${n - 1}>`
  return natural(kind, n)
}

export function expandMentions(text: string, slots: RefSlots, style: MentionStyle, natural: (kind: RefKind, n: number) => string): string {
  return normalizeMentions(text).replace(MENTION_RE, (_m, kind: RefKind, digits: string) => {
    const n = Number(digits)
    return n >= 1 && n <= slots[kind].length ? tagOf(style, kind, n, slots, natural) : ''
  })
}

export function remapMentions(text: string, prev: RefSlots, next: RefSlots): string {
  return normalizeMentions(text).replace(MENTION_RE, (m, kind: RefKind, digits: string) => {
    const src = prev[kind][Number(digits) - 1]
    if (src === undefined) return m
    const to = next[kind].indexOf(src)
    return to < 0 ? '\u0000' : `@${kind}_${to + 1}`
  }).replace(/\u0000 ?/g, '')
}

export const sameSlots = (a: RefSlots, b: RefSlots) => REF_KINDS.every((k) => a[k].length === b[k].length && a[k].every((src, i) => b[k][i] === src))
