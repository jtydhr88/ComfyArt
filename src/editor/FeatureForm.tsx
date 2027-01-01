import { useMemo, useState } from 'react'

import type { ObjectInfo, PromptGraph } from '../actionkit/types'
import { CUSTOM_ACTIONS, type CustomAction, type Marker, type Markers } from '../customMarkers'
import { t } from '../i18n'
import { GROUPS } from '../ui/workflowTabs'
import { EDITOR_UI } from './controls'
import { isOpen, markerRows, nodeLabel, titleEdits, type MarkerRow } from './markerRows'

function purposeOf(marker: Marker): string {
  const [, kind, n] = /^(\D+)(\d?)$/.exec(marker)!
  return n ? t(`links.marker.${kind}.n`, n) : t(`links.marker.${kind}`)
}

interface RowProps {
  row: MarkerRow
  graph: PromptGraph
  onPick: (id: string) => void
}

function NodeRow({ row: { marker, required, covered, value, options }, graph, onPick }: RowProps) {
  const unset = covered ? t('links.covered', covered) : t(required ? 'links.choose' : 'links.unused')
  const nodes = options.map((id) => ({ value: id, label: nodeLabel(graph, marker, id) }))
  return (
    <div className="cae-marker" data-marker={marker}>
      <div><code>@{marker}</code><small>{purposeOf(marker)}</small></div>
      {nodes.length
        ? <EDITOR_UI.Select label={`@${marker}`} value={value} options={[{ value: '', label: unset }, ...nodes]} onChange={onPick} />
        : <small>{covered ? unset : t('links.noNode')}</small>}
    </div>
  )
}

interface FormProps {
  graph: PromptGraph
  placeable: Set<string>
  objectInfo: ObjectInfo
  name: string
  linked?: CustomAction
  busy: boolean
  onRefresh: () => void
  onSave: (titles: Record<string, string>, feature: CustomAction, name: string) => void
  onCancel: () => void
}

export function FeatureForm({ graph, placeable, objectInfo, name: start, linked, busy, onRefresh, onSave, onCancel }: FormProps) {
  const [feature, setFeature] = useState<CustomAction>(linked ?? 'generate')
  const [name, setName] = useState(start)
  const [picks, setPicks] = useState<Markers>({})
  const rows = useMemo(() => markerRows(graph, feature, picks, placeable, objectInfo), [graph, feature, picks, placeable, objectInfo])

  const pickFeature = (next: CustomAction) => {
    setFeature(next)
    setPicks({})
  }

  const save = () => onSave(titleEdits(graph, rows), feature, name.trim())

  const section = (title: string, own: MarkerRow[]) => own.length > 0 && (
    <div className="ak-link-field">
      <span>{title}</span>
      {own.map((row) => <NodeRow key={row.marker} row={row} graph={graph} onPick={(id) => setPicks({ ...picks, [row.marker]: id })} />)}
    </div>
  )

  return (
    <div className="ak-link-editor" onPointerEnter={onRefresh}>
      {!linked && (
        <>
          <div className="ak-link-field">
            <span>{t('links.feature')}</span>
            <select className="cae-input" aria-label={t('links.feature')} value={feature} onChange={(e) => pickFeature(e.target.value as CustomAction)}>
              {GROUPS.map((group) => (
                <optgroup key={group} label={t(`customWorkflows.group.${group}`)}>
                  {CUSTOM_ACTIONS.filter((a) => a.group === group).map(({ id }) => <option key={id} value={id}>{t(`customWorkflows.action.${id}`)}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="ak-link-field">
            <span>{t('actionkit.link.name')}</span>
            <EDITOR_UI.TextField label={t('actionkit.link.name')} value={name} onChange={setName} />
          </div>
        </>
      )}
      <small>{t('links.nodes')}</small>
      {section(t('links.needs'), rows.filter((row) => row.required))}
      {section(t('links.optional'), rows.filter((row) => !row.required))}
      <div className="ak-link-buttons">
        <button type="button" data-action="cancel" disabled={busy} onClick={onCancel}>{t('actionkit.link.cancel')}</button>
        <button type="button" data-action="save" disabled={busy || !name.trim() || rows.some(isOpen)} onClick={save}>{t('actionkit.link.save')}</button>
      </div>
    </div>
  )
}
