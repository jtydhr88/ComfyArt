export const VIEW_URL = /(?<=["'(=\s])(?:https?:\/\/[^\s"'()<>/]+)?\/(?:api\/)?view\?[^\s"'()<>]+/g

export const viewHref = (url: string, base: string) => URL.parse(url.replaceAll('&amp;', '&'), base)?.href ?? ''

export function allowedViews(html: string, allowed: Set<string>, base: string): string[] {
  return [...new Set(html.match(VIEW_URL))].filter((u) => allowed.has(viewHref(u, base)))
}

export function replaceViews(html: string, map: Map<string, string>) {
  return html.replace(VIEW_URL, (m) => map.get(m) ?? m)
}

export async function readImage(r: Response): Promise<Blob | null> {
  if (r.ok && r.headers.get('content-type')?.startsWith('image/')) return r.blob()
  void r.body?.cancel()
  return null
}
