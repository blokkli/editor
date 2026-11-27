import { COMPOSITION_FORMAT_VERSION, nodesInOrder } from '../../shared/format'
import type {
  CompiledComposition,
  CompositionChildValues,
  CompositionMessage,
  CompositionNode,
} from '../../shared/format'
import { readConstants } from './constants'
import { collectKeyframes, compileStyles, renameValue } from './css'
import { parseSource } from './parse'
import { scopeOf } from './scope'
import { buildTree } from './tree'
import type { CompilerContext } from './types'
import { Messages } from './types'

export type CompileResult =
  | {
      success: true
      compiled: CompiledComposition
      /** The placed paragraphs' values, which the tools set on them. */
      children: CompositionChildValues[]
      /** Each node's line, in the order of `nodesInOrder`. */
      lines: number[]
      warnings: CompositionMessage[]
    }
  | {
      success: false
      errors: CompositionMessage[]
      warnings: CompositionMessage[]
    }

/** The source as stored: without what the removals take out. */
function applyRemovals(
  source: string,
  removals: { start: number; end: number }[],
): string {
  let result = source
  for (const { start, end } of [...removals].sort(
    (a, b) => b.start - a.start,
  )) {
    result = result.slice(0, start) + result.slice(end)
  }
  return result
}

/** The `style` attributes' names, renamed with the scope as the CSS's are. */
function renameStyles(
  nodes: CompositionNode[],
  keyframes: Set<string>,
  scope: string,
) {
  for (const node of nodes) {
    if (node.kind === 'text' || node.kind === 'child') continue
    if (node.style) {
      node.style = node.style.map(([prop, value]) => [
        prop,
        renameValue(prop, value, keyframes, scope),
      ])
    }
    if (node.kind === 'element') renameStyles(node.children, keyframes, scope)
    else {
      for (const slot of Object.values(node.slots)) {
        renameStyles(slot, keyframes, scope)
      }
    }
  }
}

/** The classes on panels (a `<Tab>`'s), with their component's tag. */
function collectPanelClasses(
  tree: CompositionNode[],
  context: CompilerContext,
): Map<string, string> {
  const result = new Map<string, string>()
  for (const node of nodesInOrder(tree)) {
    if (node.kind !== 'component' || !context.components[node.name]?.panel) {
      continue
    }
    for (const name of node.class?.split(/\s+/) ?? []) {
      if (name) result.set(name, node.name)
    }
  }
  return result
}

/**
 * Compiles a composition's source: checks the markup, the constants and the
 * CSS, and scopes the CSS to the composition. Pure: everything the project
 * defines comes in `context`. Whatever the source holds, the result is safe to
 * sign: what it doesn't allow is refused, with the line.
 */
export function compileComposition(
  input: string,
  context: CompilerContext,
): CompileResult {
  const messages = new Messages()
  const parsed = parseSource(input, messages)
  if (!parsed) {
    return { success: false, errors: messages.errors, warnings: [] }
  }

  const constants = readConstants(parsed.scripts, messages)
  const { tree, children, removals, lines } = buildTree(
    parsed.markup,
    parsed.source,
    constants,
    context,
    messages,
  )

  const source = applyRemovals(parsed.source, removals)
  const scope = scopeOf(source)
  const keyframes = collectKeyframes(parsed.styles)
  renameStyles(tree, keyframes, scope)
  const css = compileStyles(parsed.styles, {
    scope,
    keyframes,
    tokens: context.tokens,
    messages,
    panelClasses: collectPanelClasses(tree, context),
  })

  if (messages.errors.length) {
    return {
      success: false,
      errors: messages.errors,
      warnings: messages.warnings,
    }
  }
  return {
    success: true,
    compiled: {
      version: COMPOSITION_FORMAT_VERSION,
      scope,
      source,
      tree,
      css,
    },
    children,
    lines: nodesInOrder(tree).map((node) => lines.get(node) ?? 0),
    warnings: messages.warnings,
  }
}
