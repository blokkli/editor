// The signed text's short form of a compiled composition (`EncodedNode`,
// `EncodedCssNode` in format.ts): every page view loads it, so no key is
// written that the position can say. The compile route encodes the compiler's
// nodes; readCompiled decodes them back, one node for each, so the renderer's
// checks and the tools work on the nodes as before. No imports outside this
// folder.

import type {
  CompiledComposition,
  CompositionCssNode,
  CompositionImageStyle,
  CompositionNode,
  CompositionStyle,
  EncodedComposition,
  EncodedCssNode,
  EncodedNode,
} from './format'

/** What elements, placed paragraphs and components can have in common. */
type Common = { class?: string; id?: string; style?: CompositionStyle }

/** Written among an element's attributes, but not attributes. */
const COMMON = new Set(['class', 'id', 'style'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** Declarations as the signed text writes them: `prop:value;prop:value`. */
export function joinDeclarations(pairs: CompositionStyle): string {
  return pairs.map(([prop, value]) => `${prop}:${value}`).join(';')
}

/**
 * Declarations from the signed text: split at the semicolons outside quotes
 * and brackets, each at its first colon, as a custom property's value can hold
 * colons (and be empty). The renderer checks each pair: a value can't hold a
 * semicolon of its own (`checkDeclaration`).
 */
export function splitDeclarations(text: string): CompositionStyle {
  const pairs: CompositionStyle = []
  const add = (part: string) => {
    const colon = part.indexOf(':')
    if (colon > 0) pairs.push([part.slice(0, colon), part.slice(colon + 1)])
  }
  let depth = 0
  let quote: string | null = null
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === quote) quote = null
    } else if (c === '"' || c === "'") {
      quote = c
    } else if (c === '(' || c === '[') {
      depth++
    } else if (c === ')' || c === ']') {
      depth--
    } else if (c === ';' && depth === 0) {
      add(text.slice(start, i))
      start = i + 1
    }
  }
  add(text.slice(start))
  return pairs
}

/** `class`, `id` and `style`: written among a node's attributes. */
function encodeCommon(node: Common): Record<string, unknown> {
  const attrs: Record<string, unknown> = {}
  if (node.class) attrs.class = node.class
  if (node.id) attrs.id = node.id
  if (node.style?.length) attrs.style = joinDeclarations(node.style)
  return attrs
}

// Decoded unchecked: the renderer's checks (checkTree) come after.
function decodeCommon(attrs: Record<string, unknown>): Common {
  const result: Common = {}
  if (attrs.class !== undefined) result.class = attrs.class as string
  if (attrs.id !== undefined) result.id = attrs.id as string
  if (typeof attrs.style === 'string') {
    result.style = splitDeclarations(attrs.style)
  }
  return result
}

/** A text of the paragraph, as a node or as an attribute's or prop's value. */
const REFERENCE = '$'

/** A markup text of the paragraph. */
const MARKUP = '$h'

function encodeReferences(
  texts: Record<string, string> | undefined,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(texts ?? {}).map(([name, key]) => [name, [REFERENCE, key]]),
  )
}

function isReference(value: unknown): value is [string, unknown] {
  return Array.isArray(value) && value[0] === REFERENCE
}

/**
 * Attributes or props, split into their values and the texts among them,
 * whose keys are decoded unchecked.
 */
function splitReferences(values: Record<string, unknown>): {
  values: Record<string, unknown>
  texts?: Record<string, string>
} {
  const result: Record<string, unknown> = {}
  const texts: Record<string, string> = {}
  for (const [name, value] of Object.entries(values)) {
    if (isReference(value)) texts[name] = value[1] as string
    else result[name] = value
  }
  return Object.keys(texts).length
    ? { values: result, texts }
    : { values: result }
}

/** The compiler's nodes, short. */
export function encodeTree(nodes: CompositionNode[]): EncodedNode[] {
  return nodes.map((node): EncodedNode => {
    switch (node.kind) {
      case 'text':
        return node.text
      case 'reference':
        return [REFERENCE, node.key]
      case 'markup':
        return [MARKUP, node.key]
      case 'element': {
        const attrs = {
          ...node.attrs,
          ...encodeReferences(node.texts),
          ...encodeCommon(node),
        }
        const children = encodeTree(node.children)
        return Object.keys(attrs).length
          ? [node.tag, attrs, ...children]
          : [node.tag, ...children]
      }
      case 'child': {
        const attrs = encodeCommon(node)
        if (node.imageStyle) attrs.imageStyle = node.imageStyle
        return Object.keys(attrs).length
          ? ['#' + node.key, node.bundle, attrs]
          : ['#' + node.key, node.bundle]
      }
      case 'component': {
        const slots = Object.fromEntries(
          Object.entries(node.slots).map(([name, children]) => [
            name,
            encodeTree(children),
          ]),
        )
        const props = { ...node.props, ...encodeReferences(node.texts) }
        const attrs = encodeCommon(node)
        return Object.keys(attrs).length
          ? ['@' + node.name, props, slots, attrs]
          : ['@' + node.name, props, slots]
      }
    }
  })
}

function decodeNode(node: unknown): CompositionNode | null {
  if (typeof node === 'string') return { kind: 'text', text: node }
  if (!Array.isArray(node) || typeof node[0] !== 'string') return null
  const [head, ...rest] = node as [string, ...unknown[]]
  if (head === REFERENCE) return { kind: 'reference', key: rest[0] as string }
  if (head === MARKUP) return { kind: 'markup', key: rest[0] as string }
  if (head.startsWith('#')) {
    const attrs = isRecord(rest[1]) ? rest[1] : {}
    const { class: className, id } = decodeCommon(attrs)
    return {
      kind: 'child',
      key: head.slice(1),
      bundle: rest[0] as string,
      ...(className !== undefined ? { class: className } : {}),
      ...(id !== undefined ? { id } : {}),
      ...(attrs.imageStyle !== undefined
        ? { imageStyle: attrs.imageStyle as CompositionImageStyle }
        : {}),
    }
  }
  if (head.startsWith('@')) {
    const slots = isRecord(rest[1]) ? rest[1] : {}
    const { values: props, texts } = splitReferences(
      isRecord(rest[0]) ? rest[0] : {},
    )
    return {
      kind: 'component',
      name: head.slice(1),
      props: props as Record<string, string | number | boolean>,
      ...(texts ? { texts } : {}),
      slots: Object.fromEntries(
        Object.entries(slots).map(([name, children]) => [
          name,
          decodeTree(children),
        ]),
      ),
      ...decodeCommon(isRecord(rest[2]) ? rest[2] : {}),
    }
  }
  const attrs = isRecord(rest[0]) ? rest[0] : null
  const { values, texts } = splitReferences(
    Object.fromEntries(
      Object.entries(attrs ?? {}).filter(([name]) => !COMMON.has(name)),
    ),
  )
  const others = values as Record<string, string>
  return {
    kind: 'element',
    tag: head,
    ...(Object.keys(others).length ? { attrs: others } : {}),
    ...(texts ? { texts } : {}),
    ...decodeCommon(attrs ?? {}),
    children: decodeTree(attrs ? rest.slice(1) : rest),
  }
}

/**
 * The nodes of the signed text: one for each, unchecked. What isn't a node at
 * all is left out.
 */
export function decodeTree(nodes: unknown): CompositionNode[] {
  if (!Array.isArray(nodes)) return []
  const result: CompositionNode[] = []
  for (const node of nodes) {
    const decoded = decodeNode(node)
    if (decoded) result.push(decoded)
  }
  return result
}

/** The compiler's CSS, short. */
export function encodeCss(nodes: CompositionCssNode[]): EncodedCssNode[] {
  return nodes.map(
    (node): EncodedCssNode =>
      node.type === 'at'
        ? ['@' + node.name, node.params, encodeCss(node.children)]
        : [node.selector, joinDeclarations(node.declarations)],
  )
}

/** The CSS of the signed text, unchecked. */
export function decodeCss(nodes: unknown): CompositionCssNode[] {
  if (!Array.isArray(nodes)) return []
  const result: CompositionCssNode[] = []
  for (const node of nodes) {
    if (
      !Array.isArray(node) ||
      typeof node[0] !== 'string' ||
      typeof node[1] !== 'string'
    ) {
      continue
    }
    if (node.length === 3 && node[0].startsWith('@')) {
      result.push({
        type: 'at',
        name: node[0].slice(1),
        params: node[1],
        children: decodeCss(node[2]),
      })
    } else if (node.length === 2) {
      result.push({
        type: 'rule',
        selector: node[0],
        declarations: splitDeclarations(node[1]),
      })
    }
  }
  return result
}

/** What the compile route signs. */
export function encodeComposition(
  compiled: CompiledComposition,
): EncodedComposition {
  return {
    version: compiled.version,
    scope: compiled.scope,
    tree: encodeTree(compiled.tree),
    css: encodeCss(compiled.css),
  }
}
