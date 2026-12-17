// No imports outside this folder: the renderer and its tests use it.

import type { CompositionComponentNode, CompositionNode } from './format'

export type InsideCount = {
  /** Each item's index among those of the container, in document order. */
  indices: Map<CompositionComponentNode, number>
  count: number
}

/**
 * The items inside a container (the `<Step>`s of a `<Steps>`), at any depth:
 * in elements, and in every slot of a component, a mechanic's items included.
 * A nested container of the same tag has its own.
 */
export function countInside(
  container: CompositionComponentNode,
  components: Record<string, { inside?: string }>,
): InsideCount {
  const indices = new Map<CompositionComponentNode, number>()
  const walk = (nodes: CompositionNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'element') {
        walk(node.children)
      } else if (node.kind === 'component') {
        if (components[node.name]?.inside === container.name) {
          indices.set(node, indices.size)
        }
        if (node.name === container.name) continue
        Object.values(node.slots).forEach(walk)
      }
    }
  }
  Object.values(container.slots).forEach(walk)
  return { indices, count: indices.size }
}
