export interface Session { draft?: string; view?: 'open' | 'closed'; page?: string; camera?: { x: number; y: number; z: number } }

export function parseSession(raw: string | null): Session {
  let data: any
  try { data = JSON.parse(raw ?? '') } catch { return {} }
  const { draft, view, page, camera } = data ?? {}
  return {
    ...(typeof draft === 'string' ? { draft } : {}),
    ...(view === 'open' || view === 'closed' ? { view } : {}),
    ...(typeof page === 'string' ? { page } : {}),
    ...(camera && [camera.x, camera.y, camera.z].every(Number.isFinite) && camera.z > 0 ? { camera: { x: camera.x, y: camera.y, z: camera.z } } : {}),
  }
}
