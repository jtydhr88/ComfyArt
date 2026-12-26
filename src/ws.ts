import { uuid } from './id'

type Handler = (data: any) => void

const handlers = new Map<string, Set<Handler>>()
const RETRY_MS = 2000
const SLEPT_MS = 15000
let socket: WebSocket | null = null
let opened = false
let retry = 0
let hiddenAt = 0

export let CLIENT_ID = uuid()
const RECONNECTED = 'comfyart:reconnected'

function connect() {
  clearTimeout(retry)
  const url = new URL('/ws', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('clientId', CLIENT_ID)
  const ws = new WebSocket(url)
  socket = ws
  ws.onopen = () => {
    if (socket !== ws) return
    if (opened) for (const h of handlers.get(RECONNECTED) ?? []) h(null)
    opened = true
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

// A phone that slept can hold a socket that still looks open but is dead. The replacement needs its own
// client id: ComfyUI drops whatever socket has the old id when it notices that the old one is gone.
function wake() {
  if (document.hidden) {
    hiddenAt ||= Date.now()
    return
  }
  const slept = hiddenAt > 0 && Date.now() - hiddenAt > SLEPT_MS
  hiddenAt = 0
  if (!handlers.size || (!slept && socket && socket.readyState <= WebSocket.OPEN)) return
  const old = socket
  CLIENT_ID = uuid()
  opened = true // the page may have announced itself with the old id before any socket opened
  connect()
  old?.close()
}

document.addEventListener('visibilitychange', wake)
window.addEventListener('pageshow', wake)
window.addEventListener('online', wake)

export function onComfyEvent(type: string, handler: Handler): () => void {
  if (!socket) connect()
  if (!handlers.has(type)) handlers.set(type, new Set())
  handlers.get(type)!.add(handler)
  return () => handlers.get(type)!.delete(handler)
}

export const onReconnect = (handler: () => void) => onComfyEvent(RECONNECTED, handler)
