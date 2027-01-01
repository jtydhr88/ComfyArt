import { useMemo, useState } from 'react'
import { isLink, outputNodesOf, widgetsOf } from './catalog'
import {
  defaultInputLabel, inputTargets, isInputExposed, isMediaKind, isOutputExposed, moveInput, moveOutput, outputTargets, removeInput, removeOutput,
  toggleBatch, toggleInput, toggleOutput, updateInput, updateOutput,
} from './io'
import { splitInput } from './jsonInput'
import type { ActionUi } from './ParamsForm'
import { isMatched } from './rebind'
import type { ActionInput, ActionIo, InputKind, NodeFingerprint, ObjectInfo, OutputKind, OutputNode, PromptGraph, Translate, Widget } from './types'

export type ExposeUi = Pick<ActionUi, 'TextField' | 'Toggle' | 'Checkbox' | 'Select' | 'IconButton'>

export interface ExposePanelProps {
  graph: PromptGraph
  objectInfo: ObjectInfo
  io: ActionIo
  nodes?: Record<string, NodeFingerprint>
  onChange: (io: ActionIo) => void
  onRetargetInput?: (index: number, target: Widget) => void
  onRetargetOutput?: (index: number, target: OutputNode) => void
  t: Translate
  ui: ExposeUi
}

interface NodeGroup {
  node: string
  title: string
  classType: string
  widgets: Widget[]
}

function groupByNode(widgets: Widget[]): NodeGroup[] {
  const groups = new Map<string, NodeGroup>()
  for (const w of widgets) {
    const g = groups.get(w.node) ?? { node: w.node, title: w.title, classType: w.classType, widgets: [] }
    g.widgets.push(w)
    groups.set(w.node, g)
  }
  return [...groups.values()]
}

const matches = (q: string, ...words: string[]) => !q || words.some((w) => w.toLowerCase().includes(q))

function Kind({ kind, t }: { kind: InputKind | OutputKind; t: Translate }) {
  return <span className="ak-kind" data-kind={kind}>{t(`actionkit.kind.${kind}`)}</span>
}

interface RetargetProps<T> {
  targets: T[]
  nameOf: (target: T) => string
  onPick: (target: T) => void
  t: Translate
  ui: ExposeUi
}

function Retarget<T extends { node: string }>({ targets, nameOf, onPick, t, ui }: RetargetProps<T>) {
  if (!targets.length) return null
  const label = t('actionkit.expose.retarget')
  const names = targets.map(nameOf)
  const options = names.map((name, i) => ({
    value: String(i), label: names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} #${targets[i].node}`,
  }))
  return <ui.Select label={label} value="" options={[{ value: '', label }, ...options]} onChange={(v) => v && onPick(targets[Number(v)])} />
}

interface RowProps {
  index: number
  count: number
  t: Translate
  ui: ExposeUi
  onMove: (to: number) => void
  onRemove: () => void
}

function RowButtons({ index, count, t, ui, onMove, onRemove }: RowProps) {
  return (
    <span className="ak-exposed-buttons">
      <ui.IconButton icon="up" label={t('actionkit.expose.moveUp')} disabled={index === 0} onClick={() => onMove(index - 1)} />
      <ui.IconButton icon="down" label={t('actionkit.expose.moveDown')} disabled={index === count - 1} onClick={() => onMove(index + 1)} />
      <ui.IconButton icon="remove" label={t('actionkit.expose.remove')} onClick={onRemove} />
    </span>
  )
}

function InputFlags({ input, set, t, ui }: { input: ActionInput; set: (patch: Partial<ActionInput>) => void; t: Translate; ui: ExposeUi }) {
  return (
    <span className="ak-exposed-flags">
      {isMediaKind(input.kind) ? (
        <ui.Toggle label={t('actionkit.expose.required')} checked={Boolean(input.required)} onChange={(required) => set({ required })} />
      ) : null}
      {input.kind === 'image' ? (
        <ui.Toggle label={t('actionkit.expose.mask')} checked={input.role === 'mask'} onChange={(on) => set({ role: on ? 'mask' : undefined })} />
      ) : null}
      {input.kind === 'text' ? (
        <ui.Toggle label={t('actionkit.expose.prompt')} checked={Boolean(input.prompt)} onChange={(prompt) => set({ prompt })} />
      ) : null}
      {input.kind === 'param' && input.ptype === 'INT' ? (
        <ui.Toggle label={t('actionkit.expose.random')} checked={Boolean(input.random)} onChange={(random) => set({ random })} />
      ) : null}
    </span>
  )
}

export function ExposePanel({ graph, objectInfo, io, nodes, onChange, onRetargetInput, onRetargetOutput, t, ui }: ExposePanelProps) {
  const [query, setQuery] = useState('')
  const widgets = useMemo(() => widgetsOf(graph, objectInfo), [graph, objectInfo])
  const outputNodes = useMemo(() => outputNodesOf(graph, objectInfo), [graph, objectInfo])
  const q = query.trim().toLowerCase()
  const groups = groupByNode(widgets.filter((w) => matches(q, w.title, w.classType, w.node, w.input)))
  const candidates = outputNodes.filter((n) => matches(q, n.title, n.classType, n.node))
  const tickInput = (w: Widget) => onChange(toggleInput(io, w, defaultInputLabel(io, w, t(`actionkit.kind.${w.kind}`))))
  const tickOutput = (n: OutputNode) => onChange(toggleOutput(io, n))
  return (
    <div className="ak-expose">
      <div className="ak-expose-search">
        <ui.TextField label={t('actionkit.expose.search')} placeholder={t('actionkit.expose.search')} value={query} onChange={setQuery} />
      </div>
      <section className="ak-expose-section" data-section="inputs">
        <div className="ak-expose-title">{t('actionkit.expose.inputs')} <span className="ak-count">{io.inputs.length}</span></div>
        {io.inputs.length ? (
          <div className="ak-exposed-list">
            {io.inputs.map((it, i) => {
              const missing = !isMatched(graph, nodes, it.node, it.input)
              const lost = missing || isLink(graph[it.node].inputs[splitInput(it.input).input])
              return (
                <div key={`${it.node}/${it.input}`} className="ak-exposed" data-kind={it.kind} data-missing={missing ? '1' : undefined}>
                  <Kind kind={it.kind} t={t} />
                  <ui.TextField label={t('actionkit.expose.label')} value={it.label} onChange={(label) => onChange(updateInput(io, i, { label }))} />
                  <InputFlags input={it} set={(patch) => onChange(updateInput(io, i, patch))} t={t} ui={ui} />
                  {missing ? <span className="ak-missing">{t('actionkit.expose.missing')}</span> : null}
                  {lost && onRetargetInput ? (
                    <Retarget targets={inputTargets(io, i, widgets)} nameOf={(w) => `${w.title} · ${w.input}`} onPick={(w) => onRetargetInput(i, w)} t={t} ui={ui} />
                  ) : null}
                  <RowButtons index={i} count={io.inputs.length} t={t} ui={ui}
                    onMove={(to) => onChange(moveInput(io, i, to))} onRemove={() => onChange(removeInput(io, i))} />
                </div>
              )
            })}
          </div>
        ) : null}
        {groups.length ? groups.map((g) => (
          <div key={g.node} className="ak-expose-node" data-node={g.node}>
            <div className="ak-expose-node-head">
              <span className="ak-expose-node-title">{g.title}</span>
              <span className="ak-expose-node-type">{g.classType} #{g.node}</span>
            </div>
            {g.widgets.map((w) => (
              <div key={w.input} className="ak-candidate" data-kind={w.kind}>
                <ui.Checkbox label={w.input} checked={isInputExposed(io, w)} onChange={() => tickInput(w)} />
                <Kind kind={w.kind} t={t} />
              </div>
            ))}
          </div>
        )) : widgets.length ? null : <div className="ak-expose-empty">{t('actionkit.expose.noInputs')}</div>}
      </section>
      <section className="ak-expose-section" data-section="outputs">
        <div className="ak-expose-title">{t('actionkit.expose.outputs')} <span className="ak-count">{io.outputs.length}</span></div>
        {io.outputs.length ? (
          <div className="ak-exposed-list">
            {io.outputs.map((o, i) => {
              const missing = !isMatched(graph, nodes, o.node)
              return (
                <div key={o.node} className="ak-exposed" data-kind={o.kind} data-missing={missing ? '1' : undefined}>
                  <Kind kind={o.kind} t={t} />
                  <ui.TextField label={t('actionkit.expose.label')} value={o.label} onChange={(label) => onChange(updateOutput(io, i, { label }))} />
                  {o.kind === 'image' || o.kind === 'images' ? (
                    <ui.IconButton icon="batch" label={t('actionkit.expose.batch')} active={o.kind === 'images'} onClick={() => onChange(toggleBatch(io, i))} />
                  ) : null}
                  {missing ? <span className="ak-missing">{t('actionkit.expose.missing')}</span> : null}
                  {missing && onRetargetOutput ? (
                    <Retarget targets={outputTargets(io, i, outputNodes)} nameOf={(n) => n.title} onPick={(n) => onRetargetOutput(i, n)} t={t} ui={ui} />
                  ) : null}
                  <RowButtons index={i} count={io.outputs.length} t={t} ui={ui}
                    onMove={(to) => onChange(moveOutput(io, i, to))} onRemove={() => onChange(removeOutput(io, i))} />
                </div>
              )
            })}
          </div>
        ) : <div className="ak-expose-hint">{t('actionkit.expose.needsOutput')}</div>}
        {candidates.length ? candidates.map((n) => (
          <div key={n.node} className="ak-candidate" data-kind={n.kind}>
            <ui.Checkbox label={`${n.title} #${n.node}`} checked={isOutputExposed(io, n)} onChange={() => tickOutput(n)} />
            <Kind kind={n.kind} t={t} />
          </div>
        )) : outputNodes.length ? null : <div className="ak-expose-empty">{t('actionkit.expose.noOutputs')}</div>}
      </section>
    </div>
  )
}
