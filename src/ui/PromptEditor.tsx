import { Extension } from '@tiptap/core'
import Mention from '@tiptap/extension-mention'
import { Placeholder } from '@tiptap/extensions'
import { Fragment, Slice, type Node as PMNode } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type JSONContent, type ReactNodeViewProps } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { findSuggestionMatch, type SuggestionProps } from '@tiptap/suggestion'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'

import { refKind, type RefKind } from '../comfy'
import { refTag } from '../generate'
import { KIND_COLORS, MENTION_RE, normalizeMentions, REF_KINDS, type RefSlots } from '../mentions'
import { Icons } from './icons'

export function RefMedia({ src }: { src: string }) {
  const kind = refKind(src)
  if (kind === 'video') return <video src={src} muted preload="metadata" draggable={false} />
  if (kind === 'audio') return <span className="ca-gen__refaudio ca-icon">{Icons.music}</span>
  return <img src={src} alt="" draggable={false} />
}

interface Item { kind: RefKind; n: number; src: string }
interface Menu { items: Item[]; index: number; rect: DOMRect | null; pick: (item: Item) => void }

function inline(text: string): JSONContent[] {
  const out: JSONContent[] = []
  let at = 0
  for (const m of text.matchAll(MENTION_RE)) {
    if (m.index > at) out.push({ type: 'text', text: text.slice(at, m.index) })
    out.push({ type: 'mention', attrs: { id: `${m[1]}_${m[2]}` } })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ type: 'text', text: text.slice(at) })
  return out
}

const docOf = (text: string): JSONContent => ({ type: 'doc', content: text.split('\n').map((line) => ({ type: 'paragraph', content: inline(line) })) })

function chipify(fragment: Fragment): Fragment {
  const out: PMNode[] = []
  fragment.forEach((node) => {
    const mention = node.type.schema.nodes.mention
    if (!node.isText || !node.text) out.push(node.copy(chipify(node.content)))
    else for (const part of inline(normalizeMentions(node.text))) out.push(part.type === 'mention' ? mention.create(part.attrs) : node.type.schema.text(part.text!, node.marks))
  })
  return Fragment.fromArray(out)
}

const slotOf = (id: string) => {
  const [kind, n] = id.split('_')
  return { kind: kind as RefKind, n: Number(n) }
}

function Chip({ node, decorations }: ReactNodeViewProps) {
  const { kind, n } = slotOf(node.attrs.id)
  const src = decorations.find((d) => d.spec.src)?.spec.src as string | undefined
  return (
    <NodeViewWrapper as="span" className="ca-mention" style={{ '--ca-slot': KIND_COLORS[kind], whiteSpace: 'nowrap' } as CSSProperties} data-missing={decorations.some((d) => d.spec.missing) ? '' : undefined}>
      {src && <span className="ca-mention__thumb"><RefMedia src={src} /></span>}@{refTag(kind, n)}
    </NodeViewWrapper>
  )
}

const Chips = Mention.extend({ addNodeView: () => ReactNodeViewRenderer(Chip, { as: 'span', className: 'ca-mention-view' }) })

let typeAhead: { text: string; stop: () => void } | null = null

export function holdTypingForPrompt() {
  typeAhead?.stop()
  const held = {
    text: '',
    stop: () => {
      document.removeEventListener('keydown', onKey, true)
      clearTimeout(timer)
      if (typeAhead === held) typeAhead = null
    },
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Backspace' && held.text) {
      e.preventDefault()
      e.stopPropagation()
      held.text = [...held.text].slice(0, -1).join('')
      return
    }
    if (['Escape', 'Delete', 'Backspace', 'Enter'].includes(e.key)) return held.stop()
    if ([...e.key].length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    e.stopPropagation()
    held.text += e.key
  }
  const timer = setTimeout(held.stop, 1000)
  document.addEventListener('keydown', onKey, true)
  typeAhead = held
}

function takeTypeAhead() {
  const text = typeAhead?.text ?? ''
  typeAhead?.stop()
  return text
}

export function PromptEditor({ value, slots, placeholder, onChange, onSubmit, onDelete }: {
  value: string
  slots: RefSlots | null
  placeholder: string
  onChange: (text: string) => void
  onSubmit: () => void
  onDelete: () => void
}) {
  const [menu, setMenu] = useState<Menu | null>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState<number | null>(null)
  const live = useRef({ slots, menu, onChange, onSubmit, onDelete })
  live.current = { slots, menu, onChange, onSubmit, onDelete }
  const typed = useRef(false)

  const prompt = useEditor({
    extensions: [
      StarterKit.configure({ heading: false, blockquote: false, codeBlock: false, code: false, horizontalRule: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, link: false, trailingNode: false, bold: false, italic: false, strike: false, underline: false, dropcursor: false, gapcursor: false }),
      Placeholder.configure({ placeholder }),
      Chips.configure({
        renderText: ({ node }) => `@${node.attrs.id}`,
        renderHTML: ({ node }) => {
          const { kind, n } = slotOf(node.attrs.id)
          return ['span', { class: 'ca-mention', style: `--ca-slot: ${KIND_COLORS[kind]}` }, `@${refTag(kind, n)}`]
        },
        suggestion: {
          char: '@',
          allowedPrefixes: null,
          findSuggestionMatch: (config) => {
            const match = findSuggestionMatch(config)
            if (!match) return null
            const before = config.$position.doc.textBetween(Math.max(0, match.range.from - 1), match.range.from, '\n', '￼')
            return /[A-Za-z0-9]/.test(before) ? null : match
          },
          items: ({ query }) => {
            const q = query.toLowerCase()
            const s = live.current.slots
            if (!s) return []
            return REF_KINDS.flatMap((kind) => s[kind].map((src, i) => ({ kind, n: i + 1, src })))
              .filter((it) => !q || `${it.kind}_${it.n}`.includes(q) || refTag(it.kind, it.n).toLowerCase().includes(q))
          },
          render: () => {
            const show = (p: SuggestionProps<Item>) => setMenu((m) => ({ items: p.items, index: m && m.items === p.items ? m.index : 0, rect: p.clientRect?.() ?? null, pick: (item) => p.command({ id: `${item.kind}_${item.n}` }) }))
            return {
              onStart: show,
              onUpdate: show,
              onKeyDown: ({ event }) => {
                const m = live.current.menu
                if (!m?.items.length) return false
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  const step = event.key === 'ArrowDown' ? 1 : -1
                  setMenu({ ...m, index: (m.index + step + m.items.length) % m.items.length })
                  return true
                }
                if (event.key === 'Enter' || event.key === 'Tab') {
                  m.pick(m.items[m.index])
                  return true
                }
                if (event.key === 'Escape') {
                  setMenu(null)
                  return true
                }
                return false
              },
              onExit: () => setMenu(null),
            }
          },
        },
      }),
      Extension.create({
        name: 'mentionSources',
        addProseMirrorPlugins: () => [new Plugin({
          props: {
            decorations: (state) => {
              const s = live.current.slots
              if (!s) return null
              const marks: Decoration[] = []
              state.doc.descendants((node, pos) => {
                if (node.type.name !== 'mention') return
                const { kind, n } = slotOf(node.attrs.id)
                marks.push(Decoration.node(pos, pos + node.nodeSize, {}, n > s[kind].length ? { missing: true } : { src: s[kind][n - 1] }))
              })
              return DecorationSet.create(state.doc, marks)
            },
          },
        })],
      }),
    ],
    content: docOf(value),
    autofocus: 'end',
    onFocus: ({ editor }) => {
      const text = takeTypeAhead()
      if (text) editor.commands.insertContent({ type: 'text', text })
    },
    onUpdate: ({ editor }) => {
      typed.current = true
      live.current.onChange(editor.getText({ blockSeparator: '\n' }))
    },
    editorProps: {
      attributes: { class: 'ca-gen__prompt', spellcheck: 'false' },
      transformPastedHTML: (html) => /<!--StartFragment-->([\s\S]*)<!--EndFragment-->/.exec(html)?.[1] ?? html,
      transformPasted: (slice) => new Slice(chipify(slice.content), slice.openStart, slice.openEnd),
      handleKeyDown: (view, e) => {
        e.stopPropagation()
        if ((e.key === 'Delete' || e.key === 'Backspace') && !typed.current && view.state.doc.content.size <= 2) {
          live.current.onDelete()
          return true
        }
        if (live.current.menu?.items.length || e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return false
        live.current.onSubmit()
        return true
      },
    },
  })

  useEffect(() => {
    if (prompt && value !== prompt.getText({ blockSeparator: '\n' })) prompt.commands.setContent(docOf(value), { emitUpdate: false })
  }, [prompt, value])

  useLayoutEffect(() => {
    if (!menu?.rect || !pop.current) return setTop(null)
    const h = pop.current.offsetHeight
    setTop(menu.rect.bottom + 4 + h > innerHeight - 8 ? Math.max(8, menu.rect.top - 4 - h) : menu.rect.bottom + 4)
  }, [menu])

  const slotKey = JSON.stringify(slots)
  useEffect(() => {
    if (prompt && !prompt.isDestroyed) prompt.view.dispatch(prompt.state.tr.setMeta('slots', slotKey))
  }, [prompt, slotKey])

  return (
    <div className="ca-gen__editor" onCopy={(e) => e.stopPropagation()} onCut={(e) => e.stopPropagation()} onPaste={(e) => e.stopPropagation()}>
      <EditorContent editor={prompt} />
      {menu?.items.length && menu.rect ? createPortal(
        <div ref={pop} className="ca-pop" style={{ left: menu.rect.left, top: top ?? -9999 }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
          <div className="ca-menu ca-mentions">
            {menu.items.map((it, i) => (
              <button key={`${it.kind}_${it.n}`} type="button" className="ca-menu__item" data-on={i === menu.index || undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => menu.pick(it)}>
                <span className="ca-mentions__thumb" style={{ borderColor: KIND_COLORS[it.kind] }}><RefMedia src={it.src} /></span>
                <span className="ca-mention" style={{ '--ca-slot': KIND_COLORS[it.kind] } as CSSProperties}>@{refTag(it.kind, it.n)}</span>
              </button>
            ))}
          </div>
        </div>,
        document.body,
      ) : null}
    </div>
  )
}
