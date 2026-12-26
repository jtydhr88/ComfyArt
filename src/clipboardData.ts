import type { TLAsset, TLContent } from 'tldraw'

const OPEN = '<div data-tldraw>'
const CLOSE = '</div>'

const ESCAPES: Record<string, string> = { '<': '\\u003c', '>': '\\u003e', '&': '\\u0026' }

/** The clipboard HTML tldraw's own paste reads, as its uncompressed version 2. */
export function encodeContent(content: TLContent): string {
  const json = JSON.stringify({ type: 'application/tldraw', kind: 'content', version: 2, data: content })
  return `${OPEN}${json.replace(/[<>&]/g, (c) => ESCAPES[c])}${CLOSE}`
}

function parse(json: string): { version?: number; data?: any } | null {
  try {
    const data = JSON.parse(json)
    return data?.type === 'application/tldraw' && data.data && typeof data.data === 'object' ? data : null
  } catch {
    return null
  }
}

/** Reads back what encodeContent wrote. */
export function decodeContent(html: string): TLContent | null {
  if (!html.startsWith(OPEN) || !html.endsWith(CLOSE)) return null
  const payload = parse(html.slice(OPEN.length, -CLOSE.length))
  return payload?.version === 2 && Array.isArray(payload.data.shapes) ? payload.data as TLContent : null
}

/** The assets of copied canvas content; versions 2 and 3 both keep them uncompressed. */
export function assetsIn(json: string): TLAsset[] {
  const assets = parse(json)?.data.assets
  return Array.isArray(assets) ? assets : []
}
