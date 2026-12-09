import assert from 'node:assert/strict'
import test from 'node:test'

import { allowedViews, readImage, replaceViews, viewHref } from '../src/htmlViews.ts'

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

test('responses that are not images are not inlined', async () => {
  assert.equal(await readImage(new Response('{"a":1}', { headers: { 'content-type': 'application/json' } })), null)
  assert.equal(await readImage(new Response('<p>', { headers: { 'content-type': 'text/html' } })), null)
  assert.equal(await readImage(new Response('no', { status: 403, headers: { 'content-type': 'image/png' } })), null)
  assert.equal((await readImage(new Response('png', { headers: { 'content-type': 'image/png' } })))?.size, 3)
})
