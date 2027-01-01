import type { ActionSource } from './actionkit/types'

export interface WorkflowLink extends ActionSource { action: string; file: string }

export interface SourceList { sources: ActionSource[]; workflows: WorkflowLink[] }

export const hashesOf = (sources: ActionSource[]): Record<string, string> => Object.fromEntries(sources.map((s) => [s.path, s.hash]))

export const isStaleLink = (link: ActionSource, hashes: Record<string, string>) => !!hashes[link.path] && hashes[link.path] !== link.hash

export const sourceName = (path: string) => path.replace(/^workflows\//, '').replace(/(\.app)?\.json$/i, '')
