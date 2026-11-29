import { readResults, type FileKind, type ResultFile } from './actionkit/results'
import type { OutputKind } from './actionkit/types'

export type Picked = { text: string } | { file: ResultFile; kind: FileKind }

const fallback = (kind: OutputKind): FileKind | null => (kind === 'images' ? 'image' : kind === 'text' ? null : kind)

export function pickResults(output: unknown, kind: OutputKind): Picked[] {
  const { files, texts } = readResults(output, kind)
  if (kind === 'text') return texts.length ? [{ text: texts.join('') }] : []
  const found = files.flatMap((file): Picked[] => {
    const as = file.kind ?? fallback(kind)
    return as ? [{ file, kind: as }] : []
  })
  return kind === 'image' ? found.slice(0, 1) : found
}

export const hasResults = (output: unknown, kind: OutputKind) => pickResults(output, kind).length > 0
