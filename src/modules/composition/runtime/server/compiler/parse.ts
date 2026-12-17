import { parse, NodeTypes } from '@vue/compiler-dom'
import type {
  AttributeNode,
  DirectiveNode,
  ElementNode,
  TemplateChildNode,
} from '@vue/compiler-dom'
import type { Messages, SourcePosition } from './types'

/** Longer sources are refused before they're parsed: the route takes any input. */
export const MAX_SOURCE_BYTES = 128 * 1024

/** A `<style>` block's CSS, and where it starts in the source. */
export type StyleBlock = { css: string; start: SourcePosition }

export type ParsedSource = {
  /** The source with `\n` line endings: what the offsets refer to. */
  source: string
  /** The markup's nodes, a top-level `<template>` unwrapped. */
  markup: TemplateChildNode[]
  scripts: ElementNode[]
  styles: StyleBlock[]
}

export function isElement(node: TemplateChildNode): node is ElementNode {
  return node.type === NodeTypes.ELEMENT
}

export function isDirective(
  prop: AttributeNode | DirectiveNode,
): prop is DirectiveNode {
  return prop.type === NodeTypes.DIRECTIVE
}

function isBlank(node: TemplateChildNode): boolean {
  return node.type === NodeTypes.TEXT && !node.content.trim()
}

/**
 * Reads the source as Vue's template parser does, and splits it into the
 * markup, the `<script setup>` and the `<style>` blocks.
 */
export function parseSource(
  input: string,
  messages: Messages,
): ParsedSource | null {
  if (Buffer.byteLength(input, 'utf8') > MAX_SOURCE_BYTES) {
    messages.error(
      `The source is too long: at most ${MAX_SOURCE_BYTES / 1024} KB.`,
    )
    return null
  }

  const source = input.replace(/\r\n?/g, '\n')
  const ast = parse(source, {
    comments: false,
    onError(e) {
      messages.error(e.message, e.loc?.start)
    },
  })

  const scripts: ElementNode[] = []
  const styles: StyleBlock[] = []
  const rest: TemplateChildNode[] = []

  for (const node of ast.children) {
    if (isElement(node) && node.tag === 'script') {
      if (checkBlockAttributes(node, ['setup'], messages)) scripts.push(node)
      continue
    }
    if (isElement(node) && node.tag === 'style') {
      if (!checkBlockAttributes(node, ['scoped'], messages)) continue
      const text = node.children[0]
      if (text && text.type === NodeTypes.TEXT) {
        styles.push({ css: text.content, start: text.loc.start })
      }
      continue
    }
    rest.push(node)
  }

  // Agents write SFCs with a <template> around the markup: one at the top,
  // with nothing else beside it, is unwrapped.
  const elements = rest.filter((node) => !isBlank(node))
  const only = elements[0]
  let markup = rest
  if (
    elements.length === 1 &&
    only &&
    isElement(only) &&
    only.tag === 'template'
  ) {
    if (only.props.length) {
      messages.error(
        '<template> around the markup takes no attributes.',
        only.loc.start,
      )
    }
    markup = only.children
  }

  return { source, markup, scripts, styles }
}

/**
 * The attributes a `<script>` or `<style>` block may have. `lang` is refused:
 * constants are plain literals, and the CSS is plain CSS.
 */
function checkBlockAttributes(
  node: ElementNode,
  allowed: string[],
  messages: Messages,
): boolean {
  let ok = true
  for (const prop of node.props) {
    const name = isDirective(prop) ? prop.rawName : prop.name
    if (name === 'lang') {
      messages.error(
        `<${node.tag} lang>: no lang. ${node.tag === 'script' ? 'Constants are plain literals: no types.' : 'Plain CSS, no preprocessor.'}`,
        prop.loc.start,
      )
      ok = false
    } else if (isDirective(prop) || !allowed.includes(prop.name)) {
      messages.error(`<${node.tag}> doesn't take "${name}".`, prop.loc.start)
      ok = false
    }
  }
  if (
    node.tag === 'script' &&
    !node.props.some((p) => !isDirective(p) && p.name === 'setup')
  ) {
    messages.error(
      "<script> isn't allowed: no code runs in a composition. <script setup> may declare constants (const name = { … }).",
      node.loc.start,
    )
    ok = false
  }
  return ok
}
