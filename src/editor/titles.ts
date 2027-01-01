import type { LiveGraph, LiveNode } from './host'

function nodeAt(root: LiveGraph, id: string): LiveNode | null {
  const hosts = id.split(':')
  const last = hosts.pop()!
  let graph: LiveGraph | undefined = root
  for (const host of hosts) graph = graph?.getNodeById(host)?.subgraph
  return graph?.getNodeById(last) ?? null
}

export function placeableIds(root: LiveGraph, ids: string[]): Set<string> {
  const nodes = ids.map((id) => nodeAt(root, id))
  return new Set(ids.filter((_, i) => nodes[i] && nodes.indexOf(nodes[i]) === nodes.lastIndexOf(nodes[i])))
}

export function setTitles(root: LiveGraph, titles: Record<string, string>) {
  for (const [id, title] of Object.entries(titles)) {
    const node = nodeAt(root, id)
    if (node) node.title = title || node.constructor.title || node.type
  }
}
