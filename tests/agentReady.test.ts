import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'

import { createServer, type ViteDevServer } from 'vite'

const page = globalThis as any
let server: ViteDevServer
let release = () => {}
let status: { enabled: boolean; user: string; providers: { id: string; available: boolean }[] }
let sent: { path: string; body: any }[]
let bot: any
let refused = ''

before(async () => {
  page.BroadcastChannel = class extends EventTarget { postMessage() {} close() {} }
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'error' })
})
after(() => server.close())

beforeEach(async () => {
  const stored = new Map<string, string>()
  page.localStorage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) }
  page.location = new URL('http://comfy/comfyart/?project=p')
  page.WebSocket = class { addEventListener() {} }
  sent = []
  refused = ''
  status = { enabled: true, user: 'me', providers: [{ id: 'claude-code', available: true }] }
  const held = new Promise<void>((done) => { release = done })
  page.fetch = async (url: string, init?: RequestInit) => {
    const path = new URL(url, 'http://comfy').pathname.replace(/^\/api/, '')
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    if (init?.method === 'POST') sent.push({ path, body })
    if (path === '/comfyart/bot/status') { await held; return Response.json(status) }
    if (path === '/comfyart/bot/chats' && body) return Response.json({ chat: { id: 'c', project: 'p', user: 'me' } })
    if (path === '/comfyart/bot/chats') return Response.json({ chats: [] })
    if (path.endsWith('/send')) return refused ? Response.json({ error: refused }, { status: 403 }) : Response.json({ user_message: { id: 'm', chat_id: 'c' } })
    return Response.json({})
  }
  server.moduleGraph.invalidateAll()
  const { default: texts } = await server.ssrLoadModule('/src/locales/en.ts')
  ;(await server.ssrLoadModule('/src/i18n.ts')).setMessages('en', texts)
  bot = await server.ssrLoadModule('/src/bot.ts')
})

const agent = () => server.ssrLoadModule('/src/agent.ts')
const editor = { getDocumentSettings: () => ({ meta: {} }) }

test('a message sent while the agent status loads goes out once the status is there', async () => {
  const { sendToAgent } = await agent()
  bot.startBot('p', () => false)
  const asked = sendToAgent(editor, 'hello', [], null)
  assert.deepEqual(sent, [])
  release()
  assert.equal((await asked).id, 'm')
  assert.deepEqual(sent.map((s) => s.path), ['/comfyart/bot/chats', '/comfyart/bot/chats/c/send'])
  assert.equal(sent[0].body.provider, 'claude-code')
  assert.equal(sent[1].body.text, 'hello')
})

test('with no agent available nothing is sent and the caller learns it', async () => {
  const { sendToAgent } = await agent()
  status.providers[0].available = false
  release()
  await bot.refreshBot()
  await assert.rejects(sendToAgent(editor, 'hello', [], null), /No Agent available/)
  assert.deepEqual(sent, [])
})

test('a message handed over from the home page that the server refuses comes back into the composer', async () => {
  page.location = new URL('http://comfy/comfyart/?project=p&ask=hello')
  page.history = { replaceState() {} }
  const { takeHandoff } = await server.ssrLoadModule('/src/home/handoff.ts')
  const { draftAtom } = await agent()
  refused = 'the agent is off'
  release()
  await assert.rejects(takeHandoff({ ...editor, getViewportPageBounds: () => ({ center: { x: 0, y: 0 } }) }, () => {}), /the agent is off/)
  assert.equal(draftAtom.get(), 'hello')
})

test('the sub-agents switch is off at first, goes out with each message and is remembered', async () => {
  const { sendToAgent } = await agent()
  release()
  bot.startBot('p', () => false)
  await sendToAgent(editor, 'one', [], null)
  bot.setSubagents(true)
  await sendToAgent(editor, 'two', [], null)
  assert.deepEqual(sent.filter((s) => s.path.endsWith('/send')).map((s) => s.body.subagents), [false, true])
  server.moduleGraph.invalidateAll()
  bot = await server.ssrLoadModule('/src/bot.ts')
  assert.equal(bot.subagentsAtom.get(), true)
  bot.setSubagents(false)
  assert.equal(page.localStorage.getItem('comfyart.subagents'), '')
})
