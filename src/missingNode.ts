type Graph = Record<string, { _meta?: { pack?: string } }>

export function missingNode(body: any, prompt: Graph): { node: string; pack?: string } | null {
  const info = body?.error?.type === 'missing_node_type' ? body.error.extra_info : null
  return info?.class_type ? { node: info.class_type, pack: prompt[info.node_id]?._meta?.pack } : null
}

export function mergeErrors<T extends { id: string; error?: string }>(results: T[]) {
  const errors = [...new Set(results.flatMap((r) => r.error ?? []))]
  return [
    ...results.filter((r) => !r.error),
    ...errors.map((error) => ({ ids: results.filter((r) => r.error === error).map((r) => r.id), status: 'error', error })),
  ]
}
