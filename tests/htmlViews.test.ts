import assert from 'node:assert/strict'
import test from 'node:test'

import { allowedViews, isListedView, limiter, MAX_INLINE, readImage, replaceViews, viewCache, viewHref, withPolicy } from '../src/htmlViews.ts'

const BASE = 'http://127.0.0.1:8188/comfyart/'
const canvas = '/api/view?filename=cat.png&subfolder=&type=input'
const allowed = new Set([viewHref(canvas, BASE)])

test('only listed view URLs are inlined', () => {
  const html = `<img src="${canvas}"><img src="/api/view?filename=secret.png&subfolder=&type=output"><img src='/view?filename=cat.png&subfolder=&type=input'>`
  assert.deepEqual(allowedViews(html, allowed, BASE), [canvas])
})

test('escaped and absolute spellings of a listed URL are inlined', () => {
  const escaped = canvas.replaceAll('&', '&amp;')
  const absolute = `http://127.0.0.1:8188${canvas}`
  const html = `<img src="${escaped}"><div style="background:url(${absolute})"></div>`
  assert.deepEqual(allowedViews(html, allowed, BASE), [escaped, absolute])
})

test('add_image takes only canvas and library view URLs', () => {
  assert.equal(isListedView(canvas, allowed, BASE), true)
  assert.equal(isListedView(canvas.replaceAll('&', '&amp;'), allowed, BASE), true)
  assert.equal(isListedView('/api/view?filename=secret.png&subfolder=&type=output', allowed, BASE), false)
  assert.equal(isListedView('/api/view?filename=cat.png&subfolder=&type=temp', allowed, BASE), false)
  assert.equal(isListedView(`http://evil.test${canvas}`, allowed, BASE), false)
})

test('agent refs take URLs from any page, the library and skills but no other file', () => {
  const otherPage = '/api/view?filename=ComfyArt_00012_.png&subfolder=comfyart&type=output'
  const skill = '/api/view?filename=skill-poster-grid.png&subfolder=&type=input'
  const agent = new Set([canvas, otherPage, skill].map((u) => viewHref(u, BASE)))
  for (const u of [canvas, otherPage, skill, `http://127.0.0.1:8188${otherPage}`]) assert.equal(isListedView(u, agent, BASE), true, u)
  for (const u of [
    '/api/view?filename=ComfyArt_00013_.png&subfolder=comfyart&type=output',
    '/view?filename=ComfyArt_00012_.png&subfolder=comfyart&type=output',
    '/api/userdata/comfyart%2Fsettings.json',
    'https://evil.test/a.png?filename=secret.png&subfolder=&type=output',
    'https://example.com/cat.png',
  ]) assert.equal(isListedView(u, agent, BASE), false, u)
})

test('the same path on another origin is not inlined', () => {
  assert.deepEqual(allowedViews(`<img src="http://evil.test${canvas}">`, allowed, BASE), [])
})

test('a URL that prefixes another is replaced only where it stands alone', () => {
  const short = '/api/view?filename=a.png&type=output'
  const long = `${short}&subfolder=x`
  const html = `<img src="${short}"><img src="${long}">`
  assert.equal(replaceViews(html, new Map([[short, 'data:A']])), `<img src="data:A"><img src="${long}">`)
  assert.equal(replaceViews(html, new Map([[short, 'data:A'], [long, 'data:B']])), '<img src="data:A"><img src="data:B">')
})

test('images past the page total keep their view URL', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((n) => `/api/view?filename=${n}.png&type=output`)
  const map = new Map([[a, 'data:AAAA'], [b, 'data:BBBB'], [c, 'data:C']])
  assert.equal(replaceViews(` ${a} ${b} ${c} ${a}`, map, 15), ` data:AAAA ${b} ${c} ${a}`)
  assert.equal(replaceViews(` ${a} ${b}`, map, 18), ' data:AAAA data:BBBB')
})

test('the connect policy goes first but after the doctype', () => {
  const meta = '<meta http-equiv="Content-Security-Policy" content="connect-src data: blob:">'
  assert.equal(withPolicy('<!DOCTYPE html>\n<html><body>x</body></html>'), `<!DOCTYPE html>${meta}\n<html><body>x</body></html>`)
  assert.equal(withPolicy('  <!doctype html><p>x'), `  <!doctype html>${meta}<p>x`)
  assert.equal(withPolicy('<html><body>x</body></html>'), `${meta}<html><body>x</body></html>`)
})

test('responses that are not images are not inlined', async () => {
  assert.equal(await readImage(new Response('{"a":1}', { headers: { 'content-type': 'application/json' } })), null)
  assert.equal(await readImage(new Response('<p>', { headers: { 'content-type': 'text/html' } })), null)
  assert.equal(await readImage(new Response('no', { status: 403, headers: { 'content-type': 'image/png' } })), null)
  assert.equal((await readImage(new Response('png', { headers: { 'content-type': 'image/png' } })))?.size, 3)
})

test('video and audio are not inlined', async () => {
  assert.equal(await readImage(new Response('v', { headers: { 'content-type': 'video/mp4' } })), null)
  assert.equal(await readImage(new Response('a', { headers: { 'content-type': 'audio/mpeg' } })), null)
})

function stream(chunks: number[], onCancel: () => void) {
  let i = 0
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < chunks.length) c.enqueue(new Uint8Array(chunks[i++]))
      else c.close()
    },
    cancel: onCancel,
  })
}

test('an image over the size cap is skipped by its declared length', async () => {
  let cancelled = false
  const body = stream([MAX_INLINE + 1], () => { cancelled = true })
  const r = new Response(body, { headers: { 'content-type': 'image/png', 'content-length': String(MAX_INLINE + 1) } })
  assert.equal(await readImage(r), null)
  assert.equal(cancelled, true)
})

test('an image without a length is dropped once it reads past the cap', async () => {
  let cancelled = false
  const r = new Response(stream([4, 4, 4, 4], () => { cancelled = true }), { headers: { 'content-type': 'image/png' } })
  assert.equal(await readImage(r, 10), null)
  assert.equal(cancelled, true)
  const ok = await readImage(new Response(stream([4, 4], () => {}), { headers: { 'content-type': 'image/webp' } }), 10)
  assert.equal(ok?.size, 8)
  assert.equal(ok?.type, 'image/webp')
})

test('at most n jobs run at once', async () => {
  const run = limiter(4)
  let active = 0
  let peak = 0
  const job = async () => {
    active++
    peak = Math.max(peak, active)
    await new Promise((go) => setTimeout(go, 5))
    active--
  }
  await Promise.all(Array.from({ length: 12 }, () => run(job)))
  assert.equal(peak, 4)
})

test('each view URL is fetched once while any frame still uses it', async () => {
  const loads: string[] = []
  const cache = viewCache(async (href) => { loads.push(href); return `data:${href}` })
  const a = cache.acquire(['x', 'y'])
  const b = cache.acquire(['x'])
  assert.deepEqual(loads, ['x', 'y'])
  assert.equal(await cache.get('x'), 'data:x')
  assert.equal(cache.peek('x'), 'data:x')
  a()
  assert.equal(cache.peek('x'), 'data:x')
  assert.equal(cache.peek('y'), undefined)
  b()
  assert.equal(cache.peek('x'), undefined)
  cache.acquire(['x'])
  assert.deepEqual(loads, ['x', 'y', 'x'])
})

test('loading stops once the fetched data passes the page cap', async () => {
  const sizes: Record<string, number> = { a: 4, b: 4, c: 3, d: 5, e: 6 }
  const loads: string[] = []
  const cache = viewCache(async (href) => { loads.push(href); return 'x'.repeat(sizes[href]) })
  const { data, release } = cache.acquireUpTo(Object.keys(sizes), 10)
  assert.deepEqual((await data).map((v) => v?.length), [4, 4, 3])
  assert.deepEqual(loads, ['a', 'b', 'c'])
  release()
  assert.equal(cache.peek('a'), undefined)
})

test('a released page loads no more view URLs', async () => {
  const loads: string[] = []
  const cache = viewCache(async (href) => { loads.push(href); return 'data' })
  const { data, release } = cache.acquireUpTo(['a', 'b', 'c'])
  release()
  await data
  assert.deepEqual(loads, ['a'])
})
