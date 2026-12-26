import { atom } from 'tldraw'

import { readWorkflow } from './actionkit/check'
import { normalizeIo, primaryInput } from './actionkit/io'
import { createAction, newActionId } from './actionkit/rebind'
import { acceptsKind, producesKind, resultKind, surfaceOf } from './actionkit/surface'
import type { ActionDef, ActionValues, MediaKind, NodeFingerprint, ObjectInfo } from './actionkit/types'
import { defaultValues, randomKey } from './actionkit/values'
import { api, deleteUserFile, listUserFiles, readUserJson, writeUserText } from './comfy'
import { readLocal, writeLocal } from './localPrefs'
import { t } from './i18n'

const DIR = 'comfyart/actions'
const VALUES_KEY = 'comfyart.actionValues'
const SAFE_ID = /^[a-z0-9_-]+$/i

export const ACTION_MODEL = 'action:'
export const actionsAtom = atom<ActionDef[]>('custom actions', [])

const byName = (a: ActionDef, b: ActionDef) => a.name.localeCompare(b.name)

export function parseAction(data: unknown): ActionDef {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(t('customActions.notAction'))
  const raw = data as Record<string, unknown>
  const read = readWorkflow(raw.workflow)
  if ('problem' in read) throw new Error(read.problem.text)
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : ''
  if (!name) throw new Error(t('customActions.notAction'))
  const def = createAction({
    id: typeof raw.id === 'string' && SAFE_ID.test(raw.id) ? raw.id : newActionId(),
    name,
    workflow: read.graph,
    io: normalizeIo(raw.io),
    description: typeof raw.description === 'string' ? raw.description : undefined,
    icon: typeof raw.icon === 'string' ? raw.icon : undefined,
    keepSeeds: raw.keepSeeds === true,
  })
  if (raw.nodes && typeof raw.nodes === 'object') def.nodes = { ...def.nodes, ...(raw.nodes as Record<string, NodeFingerprint>) }
  return def
}

export async function loadActions() {
  const files = (await listUserFiles(DIR)).filter((f) => f.endsWith('.json') && !f.includes('/'))
  const broken: string[] = []
  const defs = await Promise.all(files.map(async (f) => {
    try {
      return parseAction(await readUserJson<unknown>(`${DIR}/${f}`, null))
    } catch {
      broken.push(f)
      return null
    }
  }))
  actionsAtom.set(defs.filter((d): d is ActionDef => !!d).sort(byName))
  if (broken.length) throw new Error(t('customActions.unreadable', `${DIR}/${broken.join(', ')}`))
}

export async function saveAction(def: ActionDef) {
  await writeUserText(`${DIR}/${def.id}.json`, JSON.stringify(def, null, 2))
  actionsAtom.set([...actionsAtom.get().filter((d) => d.id !== def.id), def].sort(byName))
}

export async function deleteAction(id: string) {
  await deleteUserFile(`${DIR}/${id}.json`)
  actionsAtom.set(actionsAtom.get().filter((d) => d.id !== id))
}

export const actionById = (id: string) => actionsAtom.get().find((d) => d.id === id)

export function findAction(ref: unknown): ActionDef {
  const key = String(ref ?? '').trim()
  const list = actionsAtom.get()
  const def = list.find((d) => d.id === key) ?? list.find((d) => d.name.toLowerCase() === key.toLowerCase())
  if (!def) throw new Error(`no custom action ${JSON.stringify(ref)} — see list_actions`)
  return def
}

let info: Promise<ObjectInfo> | null = null

export function objectInfo(): Promise<ObjectInfo> {
  info ??= api('/object_info').then((res) => {
    if (!res.ok) throw new Error(`object_info failed: ${res.status}`)
    return res.json() as Promise<ObjectInfo>
  }).catch((e) => {
    info = null
    throw e
  })
  return info
}

export const actionModelId = (def: ActionDef) => `${ACTION_MODEL}${def.id}`

export const actionOfModel = (workflow: string) => (workflow.startsWith(ACTION_MODEL) ? actionById(workflow.slice(ACTION_MODEL.length)) ?? null : null)

export const outputKindOf = (def: ActionDef) => resultKind(def.io.outputs[0]?.kind)

export const toolActions = (kind: MediaKind) => actionsAtom.get().filter((d) => acceptsKind(d, kind))

export const modelActions = (kind: 'image' | 'video' | 'audio') => actionsAtom.get().filter((d) => surfaceOf(d) === 'model' && producesKind(d, kind))

export const isQuickRun = (def: ActionDef) => def.io.inputs.every((it) => it === primaryInput(def.io))

export type Place = 'imageTool' | 'videoTool' | 'audioTool' | 'modelTool' | 'imageModel' | 'videoModel' | 'audioModel' | 'agent'

export function placeOf(def: ActionDef): Place {
  const primary = primaryInput(def.io)
  if (primary) return `${primary.kind}Tool` as Place
  const out = outputKindOf(def)
  return surfaceOf(def) === 'model' && (out === 'image' || out === 'video' || out === 'audio') ? `${out}Model` : 'agent'
}

function storedValues(): Record<string, ActionValues> {
  try {
    const data = JSON.parse(readLocal(VALUES_KEY) ?? '{}')
    return data && typeof data === 'object' ? data : {}
  } catch {
    return {}
  }
}

export const lastValues = (def: ActionDef): ActionValues => ({ ...defaultValues(def), ...storedValues()[def.id] })

export function rememberValues(id: string, values: ActionValues) {
  writeLocal(VALUES_KEY, JSON.stringify({ ...storedValues(), [id]: values }))
}

export function renameValues(id: string, keys: Record<string, string>) {
  const stored = storedValues()[id]
  if (!stored || !Object.keys(keys).length) return
  rememberValues(id, Object.fromEntries(Object.entries(stored).map(([k, v]) => {
    const base = k.endsWith('.random') ? k.slice(0, -'.random'.length) : k
    return [keys[base] ? (k === base ? keys[base] : randomKey(keys[base])) : k, v]
  })))
}
