export interface Limits { min?: number; max?: number; integer: boolean }

export function typed(raw: string, { min = -Infinity, max = Infinity, integer }: Limits): { text: string; value?: number | null } {
  if (!raw.trim()) return { text: raw, value: null }
  const n = integer ? Math.round(Number(raw)) : Number(raw)
  if (!Number.isFinite(n)) return { text: raw }
  const value = Math.min(max, Math.max(min, n))
  return { text: Math.abs(n) > Math.abs(value) ? String(value) : raw, value }
}
