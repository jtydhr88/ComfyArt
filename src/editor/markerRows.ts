import { propsOf, titleOf, titleTags, widgetSpecOf } from '../actionkit/catalog'
import type { ObjectInfo, PromptGraph } from '../actionkit/types'
import { candidatesFor, findMarkers, requiredMarkers, specOf, textKeyOf, type CustomAction, type Marker, type Markers } from '../customMarkers'

export interface MarkerRow { marker: Marker; required: boolean; covered: string; value: string; options: string[] }

export const isOpen = (row: MarkerRow) => row.required && !row.value && !row.covered

const TEXT_START = 24
const isText = (marker: Marker) => marker === 'prompt' || marker === 'lyrics'

export function nodeLabel(graph: PromptGraph, marker: Marker, id: string): string {
  const name = `${titleOf(graph[id])} #${id}`
  const key = isText(marker) && textKeyOf(graph[id], marker)
  const text = key ? Array.from(String(graph[id].inputs[key]).replace(/\s+/g, ' ').trim()) : []
  if (!text.length) return name
  return `${name}: ${text.slice(0, TEXT_START).join('')}${text.length > TEXT_START ? '…' : ''}`
}

function narrowed(graph: PromptGraph, marker: Marker, ids: string[], objectInfo: ObjectInfo): string[] {
  const infoOf = (id: string) => objectInfo[graph[id].class_type]
  if (marker === 'unet') return ids.filter((id) => infoOf(id)?.output?.[0] === 'MODEL')
  if (marker === 'save') return ids.filter((id) => infoOf(id)?.output_node)
  if (!isText(marker)) return ids
  const multiline = ids.filter((id) => {
    const spec = widgetSpecOf(graph[id], infoOf(id), textKeyOf(graph[id], marker)!)
    return spec && propsOf(spec).multiline
  })
  return multiline.length ? multiline : ids
}

export function markerRows(graph: PromptGraph, action: CustomAction, picks: Markers, placeable: Set<string>, objectInfo: ObjectInfo): MarkerRow[] {
  const carried = findMarkers(graph)
  const required = requiredMarkers(graph, action)
  const optional: Marker[] = required.includes('save') ? specOf(action).optional : [...specOf(action).optional, 'save']

  const row = (marker: Marker): MarkerRow => {
    const usable = candidatesFor(graph, action, marker).filter((id) => placeable.has(id))
    const fitting = narrowed(graph, marker, usable, objectInfo)
    const options = usable.filter((id) => fitting.includes(id) || id === carried[marker])
    const only = required.includes(marker) && options.length === 1 ? options[0] : ''
    const value = picks[marker] ?? carried[marker] ?? only
    return { marker, required: required.includes(marker), covered: '', value: !value || options.includes(value) ? value : only, options }
  }

  const sizeRows = (): MarkerRow[] => {
    const size = row('size')
    if (size.options.length && !carried.width && !carried.height) return [size]
    const sides = [row('width'), row('height')]
    if (!picks.size && !carried.size) size.value = ''
    return [
      { ...size, covered: sides.every((side) => side.value) ? '@width + @height' : '' },
      ...sides.map((side) => ({ ...side, required: size.required, covered: size.value ? '@size' : '' })),
    ]
  }

  const isShown = ({ marker, required: needed, options }: MarkerRow) => needed || !!carried[marker] || (marker !== 'save' && options.length > 0)
  const listed = [...required, ...optional]
  return listed.flatMap((marker) => (marker === 'size' ? sizeRows() : [row(marker)])).filter(isShown)
}

const withoutMarker = (title: string, marker: Marker) => title.replace(new RegExp(`(^|[\\s,]+)@${marker}(?![^\\s,])`, 'gi'), '').replace(/^[\s,]+/, '')

export function titleEdits(graph: PromptGraph, rows: MarkerRow[]): Record<string, string> {
  const edits: Record<string, string> = {}
  for (const [id, node] of Object.entries(graph)) {
    const tags = titleTags(node)
    for (const { marker, value } of rows) {
      if (tags.includes(`@${marker}`) === (value === id)) continue
      const title = edits[id] ?? node._meta?.title ?? ''
      edits[id] = value === id ? `${title} @${marker}`.trim() : withoutMarker(title, marker)
    }
  }
  return edits
}
