export const VIEW_URL = /(?<=["'(=\s])(?:https?:\/\/[^\s"'()<>/]+)?\/(?:api\/)?view\?[^\s"'()<>]+/g
export const MAX_INLINE = 10 * 1024 * 1024
export const MAX_PAGE_INLINE = 50 * 1024 * 1024

export const viewHref = (url: string, base: string) => URL.parse(url.replaceAll('&amp;', '&'), base)?.href ?? ''

export const isListedView = (url: string, allowed: Set<string>, base: string) => allowed.has(viewHref(url, base))

export function allowedViews(html: string, allowed: Set<string>, base: string): string[] {
  return [...new Set(html.match(VIEW_URL))].filter((u) => isListedView(u, allowed, base))
}

export function replaceViews(html: string, map: Map<string, string>, max = MAX_PAGE_INLINE) {
  let total = 0
  return html.replace(VIEW_URL, (m) => {
    const data = map.get(m)
    return data && (total += data.length) <= max ? data : m
  })
}

const POLICY = `<meta http-equiv="Content-Security-Policy" content="connect-src data: blob:">`

export const withPolicy = (html: string) => html.replace(/^\s*(<!doctype[^>]*>)?/i, (m) => m + POLICY)

export async function readImage(r: Response, max = MAX_INLINE): Promise<Blob | null> {
  const type = r.headers.get('content-type') ?? ''
  if (!r.ok || !r.body || !type.startsWith('image/') || Number(r.headers.get('content-length')) > max) {
    void r.body?.cancel()
    return null
  }
  const reader = r.body.getReader()
  const parts: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    size += chunk.value.length
    if (size > max) {
      void reader.cancel()
      return null
    }
    parts.push(chunk.value)
  }
  return new Blob(parts, { type })
}

export function limiter(n: number) {
  let active = 0
  const waiting: (() => void)[] = []
  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (active < n) active++
    else await new Promise<void>((go) => waiting.push(go))
    try {
      return await job()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else active--
    }
  }
}

type Entry = { refs: number; data: Promise<string | null>; value?: string | null }

export function viewCache(load: (href: string) => Promise<string | null>) {
  const entries = new Map<string, Entry>()
  const acquire = (hrefs: string[]) => {
    for (const href of hrefs) {
      const known = entries.get(href)
      if (known) {
        known.refs++
        continue
      }
      const entry: Entry = { refs: 1, data: load(href) }
      void entry.data.then((value) => { entry.value = value })
      entries.set(href, entry)
    }
    return () => {
      for (const href of hrefs) {
        const entry = entries.get(href)
        if (entry && --entry.refs === 0) entries.delete(href)
      }
    }
  }
  const get = (href: string) => entries.get(href)?.data ?? Promise.resolve(null)
  return {
    acquire,
    get,
    peek: (href: string) => entries.get(href)?.value,
    acquireUpTo(hrefs: string[], max = MAX_PAGE_INLINE) {
      const releases: (() => void)[] = []
      let stopped = false
      const data = (async () => {
        const out: (string | null)[] = []
        let total = 0
        for (const href of hrefs) {
          if (stopped || total > max) break
          releases.push(acquire([href]))
          const value = await get(href)
          total += value?.length ?? 0
          out.push(value)
        }
        return out
      })()
      return {
        data,
        release: () => {
          stopped = true
          releases.forEach((release) => release())
        },
      }
    },
  }
}
