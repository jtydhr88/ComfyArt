export const sentSince = (messages: { role: string }[], seen: number) => messages.slice(seen).some((m) => m.role === 'user')

export function chatToOpen(chats: { id: string; updated_at: number }[], left: string | null): string | null {
  if (left === '') return null
  const newest = [...chats].sort((a, b) => b.updated_at - a.updated_at)[0]
  return (chats.find((c) => c.id === left) ?? newest)?.id ?? null
}
