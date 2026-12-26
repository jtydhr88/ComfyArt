export interface Camera { x: number; y: number; z: number }

/** What one browser remembers about one project. A maximized chat reopens beside the canvas. chat is null after "new chat" and missing when never set. */
export interface Session { chat?: string | null; draft?: string; view?: 'open' | 'closed'; page?: string; camera?: Camera }

const VIEWS = ['open', 'closed']

export function parseSession(raw: string | null): Session {
  let data: any
  try { data = JSON.parse(raw ?? '') } catch { return {} }
  if (!data || typeof data !== 'object') return {}
  const { chat, draft, view, page, camera } = data
  return {
    ...(chat === null || typeof chat === 'string' ? { chat } : {}),
    ...(typeof draft === 'string' ? { draft } : {}),
    ...(VIEWS.includes(view) ? { view } : {}),
    ...(typeof page === 'string' ? { page } : {}),
    ...(camera && [camera.x, camera.y, camera.z].every(Number.isFinite) && camera.z > 0 ? { camera: { x: camera.x, y: camera.y, z: camera.z } } : {}),
  }
}

/** The chat to reopen: the saved one, or the latest one of the project in a browser that has none saved. */
export function chatToResume(session: Session, chats: { id: string; updated_at: number }[]): string | null {
  if (session.chat !== undefined) return chats.find((c) => c.id === session.chat)?.id ?? null
  return chats.reduce<{ id: string; updated_at: number } | null>((last, c) => (!last || c.updated_at > last.updated_at ? c : last), null)?.id ?? null
}
