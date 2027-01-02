// The texts of the paragraph a compiled composition refers to: what editors
// and translators edit. No imports outside this folder (types aside).

import type { CompositionComponentDefinition } from '../types'
import type { CompositionNode, CompositionTextRole } from './format'

/**
 * A text the tree refers to: its key, its role, and whether it may not be
 * empty.
 */
export type CompositionTextUse = {
  key: string
  role: CompositionTextRole
  required: boolean
}

/**
 * The texts a tree refers to, in document order: an element's content, plain
 * or markup, its attributes, a component's text props. A text in several places
 * is listed once, where it comes first. A required text prop's text may not be
 * empty, wherever else it is.
 */
export function collectTexts(
  nodes: CompositionNode[],
  components: Record<string, CompositionComponentDefinition>,
): CompositionTextUse[] {
  const result = new Map<string, CompositionTextUse>()
  const add = (key: string, role: CompositionTextRole, required = false) => {
    const earlier = result.get(key)
    if (!earlier) result.set(key, { key, role, required })
    else if (required) earlier.required = true
  }
  const walk = (list: CompositionNode[]) => {
    for (const node of list) {
      if (node.kind === 'reference') {
        add(node.key, 'plain')
      } else if (node.kind === 'markup') {
        add(node.key, 'markup')
      } else if (node.kind === 'element') {
        for (const key of Object.values(node.texts ?? {})) add(key, 'plain')
        walk(node.children)
      } else if (node.kind === 'component') {
        const props = components[node.name]?.props ?? {}
        for (const [name, key] of Object.entries(node.texts ?? {})) {
          const prop = props[name]
          add(key, 'plain', !!prop && 'required' in prop && !!prop.required)
        }
        Object.values(node.slots).forEach(walk)
      }
    }
  }
  walk(nodes)
  return [...result.values()]
}
