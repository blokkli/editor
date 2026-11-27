// The declarations the browser doesn't understand, as warnings: the compiler
// checks what a declaration may do, the browser's own grammar what it means
// (`padding: 10pz`). `var()` passes whatever else the value holds.

import {
  nodesInOrder,
  type CompiledComposition,
  type CompositionCssNode,
  type CompositionMessage,
} from '../shared/format'
import { SCOPE_ATTRIBUTE, withoutScope } from '../shared/css'

type Supports = (property: string, value: string) => boolean

function isUnknown(
  supports: Supports,
  property: string,
  value: string,
): boolean {
  if (property.startsWith('--')) return false
  return !supports(property, value.replace(/\s*!important\s*$/i, ''))
}

/**
 * Warns about each declaration of the CSS and the `style` attributes that the
 * browser doesn't understand. Not inside `@supports`: what's there may be
 * unknown on purpose. Nothing without `CSS.supports`.
 */
export function checkDeclarations(
  compiled: CompiledComposition,
  lines: number[],
  supports: Supports | undefined = globalThis.CSS?.supports?.bind(
    globalThis.CSS,
  ),
): CompositionMessage[] {
  if (!supports) return []
  const prefix = `[${SCOPE_ATTRIBUTE}="${compiled.scope}"] `
  const messages: CompositionMessage[] = []
  const seen = new Set<string>()
  const warn = (
    where: string,
    property: string,
    value: string,
    line?: number,
  ) => {
    const message = `${where}: "${property}: ${value}" isn't CSS the browser understands, so it ignores the declaration.`
    if (seen.has(message)) return
    seen.add(message)
    messages.push({ message, line })
  }

  const visit = (nodes: CompositionCssNode[], keyframes: string | null) => {
    for (const node of nodes) {
      if (node.type === 'at') {
        if (node.name === 'supports') continue
        // The name as the agent wrote it, without the scope.
        visit(
          node.children,
          node.name === 'keyframes'
            ? withoutScope(node.params, compiled.scope)
            : null,
        )
        continue
      }
      const where = keyframes
        ? `@keyframes ${keyframes} ${node.selector}`
        : withoutScope(
            node.selector.split(prefix).join(''),
            compiled.scope,
          ).trim()
      for (const [property, value] of node.declarations) {
        if (isUnknown(supports, property, value)) warn(where, property, value)
      }
    }
  }
  visit(compiled.css, null)

  nodesInOrder(compiled.tree).forEach((node, n) => {
    if (node.kind === 'child' || !node.style) return
    const where =
      node.kind === 'element' ? `<${node.tag}> style` : `<${node.name}> style`
    for (const [property, value] of node.style) {
      if (isUnknown(supports, property, value)) {
        warn(where, property, value, lines[n] || undefined)
      }
    }
  })
  return messages
}
