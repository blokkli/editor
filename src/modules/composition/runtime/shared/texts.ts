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
 * or markup, its attributes, a component's text props. A required text prop's
 * text may not be empty.
 */
export function collectTexts(
  nodes: CompositionNode[],
  components: Record<string, CompositionComponentDefinition>,
): CompositionTextUse[] {
  const result: CompositionTextUse[] = []
  const walk = (list: CompositionNode[]) => {
    for (const node of list) {
      if (node.kind === 'reference') {
        result.push({ key: node.key, role: 'plain', required: false })
      } else if (node.kind === 'markup') {
        result.push({ key: node.key, role: 'markup', required: false })
      } else if (node.kind === 'element') {
        for (const key of Object.values(node.texts ?? {})) {
          result.push({ key, role: 'plain', required: false })
        }
        walk(node.children)
      } else if (node.kind === 'component') {
        const props = components[node.name]?.props ?? {}
        for (const [name, key] of Object.entries(node.texts ?? {})) {
          const prop = props[name]
          result.push({
            key,
            role: 'plain',
            required: !!prop && 'required' in prop && !!prop.required,
          })
        }
        Object.values(node.slots).forEach(walk)
      }
    }
  }
  walk(nodes)
  return result
}
