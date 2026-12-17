import { COMPOSITION_FORMAT_VERSION, nodesInOrder } from '../../shared/format'
import type {
  CompiledComposition,
  CompositionChildValues,
  CompositionMessage,
  CompositionNode,
  CompositionTextRole,
} from '../../shared/format'
import { readConstants } from './constants'
import { scopedClass } from '../../shared/css'
import {
  collectCustomProperties,
  collectKeyframes,
  compileStyles,
  renameValue,
} from './css'
import { parseSource } from './parse'
import { unknownTokenWarning } from './warnings'
import { scopeOf } from '../../shared/scope'
import { buildTree } from './tree'
import type { CompilerContext } from './types'
import { Messages } from './types'

export type CompileResult =
  | {
      success: true
      compiled: CompiledComposition
      /**
       * The source as stored, beside the signed output: without the placed
       * paragraphs' field values. Its `scopeOf` is the output's scope.
       */
      source: string
      /** The placed paragraphs' values, which the tools set on them. */
      children: CompositionChildValues[]
      /** The texts the source refers to (`texts.title`), by key. */
      texts: Record<string, CompositionTextRole>
      /** Each node's line, in the order of `nodesInOrder`. */
      lines: number[]
      warnings: CompositionMessage[]
    }
  | {
      success: false
      errors: CompositionMessage[]
      warnings: CompositionMessage[]
    }

/** Half of a UTF-16 pair without its other half. */
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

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
    if (
      node.kind === 'text' ||
      node.kind === 'reference' ||
      node.kind === 'markup' ||
      node.kind === 'child'
    ) {
      continue
    }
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

/**
 * The site's classes (`context.siteClasses`) as the renaming needs them: every
 * name that stays as written, and each modifier's classes.
 */
function siteClassNames(context: CompilerContext): {
  names: Set<string>
  modifierOf: Map<string, string[]>
} {
  const names = new Set<string>()
  const modifierOf = new Map<string, string[]>()
  for (const [name, definition] of Object.entries(context.siteClasses ?? {})) {
    names.add(name)
    for (const modifier of Object.keys(definition.modifiers ?? {})) {
      names.add(modifier)
      modifierOf.set(modifier, [...(modifierOf.get(modifier) ?? []), name])
    }
  }
  // A name that is a class of its own needs no other.
  for (const name of Object.keys(context.siteClasses ?? {})) {
    modifierOf.delete(name)
  }
  return { names, modifierOf }
}

/**
 * The classes the markup sets, renamed with the scope: in the CSS too, so the
 * site's classes of the same name don't reach the composition's elements.
 * Except the site's classes that compositions may use (`context.siteClasses`):
 * they stay as written, in the markup and the CSS, so the site's rules apply.
 * Returns the renamed ones.
 */
function renameClasses(
  tree: CompositionNode[],
  scope: string,
  context: CompilerContext,
  lines: WeakMap<CompositionNode, number>,
  messages: Messages,
): Set<string> {
  const { names: siteNames, modifierOf } = siteClassNames(context)
  const classes = new Set<string>()
  for (const node of nodesInOrder(tree)) {
    if (!node.class) continue
    const names = node.class.split(/\s+/).filter(Boolean)
    const at = { line: lines.get(node) ?? 0, column: 0 }
    for (const name of names) {
      const bases = modifierOf.get(name)
      if (bases && !bases.some((base) => names.includes(base))) {
        messages.warn(
          `class "${name}" only works together with ${bases.map((b) => `"${b}"`).join(' or ')} on the same element.`,
          at,
        )
      }
      if (
        siteNames.has(name) &&
        node.kind === 'component' &&
        context.components[node.name]?.panel
      ) {
        // The module hides inactive panels at zero specificity: a site rule
        // outside a cascade layer that sets `display` would show them.
        messages.warn(
          `class "${name}" is the site's: on a <${node.name}>, its rules may show the panel while it's inactive. Put it on an element inside.`,
          at,
        )
      }
    }
    names
      .filter((name) => !siteNames.has(name))
      .forEach((name) => classes.add(name))
    node.class = names
      .map((name) => (siteNames.has(name) ? name : scopedClass(name, scope)))
      .join(' ')
  }
  return classes
}

/** The custom properties the `style` attributes set (`--i`). */
function collectStyleProperties(tree: CompositionNode[]): Set<string> {
  const result = new Set<string>()
  for (const node of nodesInOrder(tree)) {
    if (node.kind === 'child') continue
    for (const [prop] of node.style ?? []) {
      if (prop.startsWith('--')) result.add(prop)
    }
  }
  return result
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
  // A lone surrogate (half a character): the source travels on its own to the
  // backend, whose JSON parser (PHP's) refuses it.
  if (LONE_SURROGATE.test(input)) {
    messages.error(
      'The source holds an incomplete character (a lone surrogate): write the character again.',
      { line: 1, column: 0 },
    )
    return { success: false, errors: messages.errors, warnings: [] }
  }
  const parsed = parseSource(input, messages)
  if (!parsed) {
    return { success: false, errors: messages.errors, warnings: [] }
  }

  const constants = readConstants(parsed.scripts, messages)
  const { tree, children, texts, removals, lines } = buildTree(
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
  const panelClasses = collectPanelClasses(tree, context)
  const ownProperties = collectCustomProperties(parsed.styles)
  collectStyleProperties(tree).forEach((prop) => ownProperties.add(prop))
  // The tokens of the style attributes: only now are the composition's own
  // properties known.
  for (const node of nodesInOrder(tree)) {
    if (node.kind === 'child' || !node.style) continue
    for (const [prop, value] of node.style) {
      const warning = unknownTokenWarning(value, context.tokens, ownProperties)
      if (warning) {
        messages.warn(`style ${prop}: ${warning}`, {
          line: lines.get(node) ?? 0,
          column: 0,
        })
      }
    }
  }
  const classes = renameClasses(tree, scope, context, lines, messages)
  const css = compileStyles(parsed.styles, {
    scope,
    keyframes,
    tokens: context.tokens,
    messages,
    panelClasses,
    classes,
    ownProperties,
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
      tree,
      css,
    },
    source,
    children,
    texts,
    lines: nodesInOrder(tree).map((node) => lines.get(node) ?? 0),
    warnings: messages.warnings,
  }
}
