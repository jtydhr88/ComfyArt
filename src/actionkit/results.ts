import type { OutputKind } from './types'

export type FileKind = Exclude<OutputKind, 'images' | 'text'>

export interface ResultFile {
  filename: string
  subfolder: string
  type: string
  kind: FileKind | null
  width?: number
  height?: number
}

export interface Results {
  files: ResultFile[]
  texts: string[]
}

const KEY_KIND: Record<string, FileKind> = { images: 'image', gifs: 'video', video: 'video', videos: 'video', audio: 'audio', '3d': 'model' }

const EXTENSIONS: Array<[RegExp, FileKind]> = [
  [/\.(png|jpe?g|webp|bmp|tiff?|avif)$/i, 'image'],
  [/\.(mp4|webm|mov|mkv|avi|gif)$/i, 'video'],
  [/\.(wav|mp3|flac|ogg|opus|m4a|aac)$/i, 'audio'],
  [/\.(glb|gltf|obj|ply|fbx|stl|usdz|splat|spz|ksplat)$/i, 'model'],
]

const FILE_KINDS: readonly string[] = ['image', 'video', 'audio', 'model']

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

const isFileItem = (v: unknown): v is Record<string, unknown> & { filename: string } => isRecord(v) && typeof v.filename === 'string'

function kindOf(item: Record<string, unknown> & { filename: string }, key: string): FileKind | null {
  const meta = isRecord(item.metadata) ? item.metadata.kind : undefined
  if (typeof meta === 'string' && FILE_KINDS.includes(meta)) return meta as FileKind
  if (KEY_KIND[key]) return KEY_KIND[key]
  return EXTENSIONS.find(([pattern]) => pattern.test(item.filename))?.[1] ?? null
}

export const isTemp = (file: Pick<ResultFile, 'type'>): boolean => file.type === 'temp'

export function readResults(output: unknown, expected: OutputKind): Results {
  if (!isRecord(output)) return { files: [], texts: [] }
  const want: FileKind | 'text' = expected === 'images' ? 'image' : expected
  const files: ResultFile[] = []
  const named: string[] = []
  const other: string[] = []
  for (const [key, value] of Object.entries(output)) {
    if (!Array.isArray(value)) continue
    for (const item of value) {
      if (isFileItem(item)) {
        const subfolder = typeof item.subfolder === 'string' ? item.subfolder : ''
        const meta = isRecord(item.metadata) ? item.metadata : {}
        const size = typeof meta.width === 'number' && typeof meta.height === 'number' ? { width: meta.width, height: meta.height } : {}
        files.push({ filename: item.filename, subfolder, type: typeof item.type === 'string' ? item.type : 'output', kind: kindOf(item, key), ...size })
      } else if (typeof item === 'string' && want === 'text') (key === 'text' ? named : other).push(item)
    }
  }
  return { files: [...files.filter((f) => f.kind === want), ...files.filter((f) => f.kind !== want)], texts: [...named, ...other] }
}
