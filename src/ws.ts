import { uuid } from './id'

type Handler = (data: any) => void

const handlers = new Map<string, Set<Handler>>()
const RETRY_MS = 2000
const SLEPT_MS = 15000
const PROBE_MS = 2000
let socket: WebSocket | null = null
let retry = 0
let hiddenAt = Date.now()

export let CLIENT_ID = ''
const RECONNECTED = 'comfyart:reconnected'

function connect() {
  clearTimeout(retry)
  const again = !!CLIENT_ID
  CLIENT_ID = uuid()
  const url = new URL('/ws', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('clientId', CLIENT_ID)
  const ws = new WebSocket(url)
  socket = ws
  ws.onopen = () => {
    if (socket !== ws) return
    if (again) for (const h of handlers.get(RECONNECTED) ?? []) h(null)
  }
  ws.onmessage = (e) => {
    if (socket !== ws || typeof e.data !== 'string') return
    let msg: { type?: string; data?: unknown }
    try { msg = JSON.parse(e.data) } catch { return }
    for (const h of handlers.get(msg.type ?? '') ?? []) h(msg.data)
  }
  ws.onclose = () => {
    if (socket !== ws) return
    socket = null
    retry = window.setTimeout(connect, RETRY_MS)
  }
}

function probe() {
  return new Promise<boolean>((resolve) => {
    const done = (heard: boolean) => {
      clearTimeout(timer)
      stop()
      resolve(heard)
    }
    const timer = setTimeout(() => done(false), PROBE_MS)
    const stop = onComfyEvent('comfyart-ws-probe', () => done(true))
    fetch('/api/comfyart/ws_probe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: CLIENT_ID }) }).catch(() => { })
  })
}

async function wake() {
  const ws = socket
  if (ws?.readyState === WebSocket.OPEN && (await probe() || socket !== ws)) return
  connect()
  ws?.close()
}

export function watchWake() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (Date.now() - hiddenAt >= SLEPT_MS) void wake()
  })
  window.addEventListener('pageshow', (e) => { if (e.persisted) void wake() })
  window.addEventListener('online', () => void wake())
}

export function onComfyEvent(type: string, handler: Handler): () => void {
  if (!socket) connect()
  if (!handlers.has(type)) handlers.set(type, new Set())
  handlers.get(type)!.add(handler)
  return () => handlers.get(type)!.delete(handler)
}

export const onReconnect = (handler: () => void) => onComfyEvent(RECONNECTED, handler)
