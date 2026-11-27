// What the compiler writes and the renderer reads: the format of a compiled,
// signed composition. No imports outside this folder.

/** The version the compiler writes. The renderer converts older ones. */
export const COMPOSITION_FORMAT_VERSION = 1

/** Declarations of a `style` attribute, as property and value pairs. */
export type CompositionStyle = [property: string, value: string][]

/**
 * How an image is shown, as the agent writes it (`:image-style`): its share of
 * the composition's width per breakpoint, the crop the site loads, and whether
 * it loads first.
 */
export type CompositionImageStyle = {
  /** A percentage or a length, for all widths or per breakpoint (`base`, `md`, …). */
  width?: string | Record<string, string>
  /** Width over height, e.g. `4/3`. */
  ratio?: string
  priority?: boolean
}

export type CompositionTextNode = { kind: 'text'; text: string }

export type CompositionElementNode = {
  kind: 'element'
  tag: string
  attrs?: Record<string, string>
  class?: string
  id?: string
  style?: CompositionStyle
  children: CompositionNode[]
}

/** A placed paragraph: the paragraph renders itself, found by its key. */
export type CompositionChildNode = {
  kind: 'child'
  key: string
  bundle: string
  class?: string
  id?: string
  imageStyle?: CompositionImageStyle
}

/** A primitive or a mechanic. */
export type CompositionComponentNode = {
  kind: 'component'
  name: string
  props: Record<string, string | number | boolean>
  class?: string
  id?: string
  style?: CompositionStyle
  slots: Record<string, CompositionNode[]>
}

export type CompositionNode =
  | CompositionTextNode
  | CompositionElementNode
  | CompositionChildNode
  | CompositionComponentNode

/** A rule of the CSS, with its selector already scoped. */
export type CompositionCssRule = {
  type: 'rule'
  selector: string
  declarations: [property: string, value: string][]
}

/** An at-rule (`@media`, `@container`, `@keyframes`, …) and what's inside it. */
export type CompositionCssAtRule = {
  type: 'at'
  name: string
  params: string
  children: CompositionCssNode[]
}

export type CompositionCssNode = CompositionCssRule | CompositionCssAtRule

/** What's signed. Stored as one string (`compiled`), so the bytes stay. */
export type CompiledComposition = {
  version: number
  /** The value of the wrapper's `data-bkc`. */
  scope: string
  /** The source as stored: without the placed paragraphs' field values. */
  source: string
  tree: CompositionNode[]
  css: CompositionCssNode[]
}

/** The option's value: the compiled composition and its signature. */
export type StoredComposition = {
  /** `JSON.stringify(CompiledComposition)`. */
  compiled: string
  /** ECDSA P-256 with SHA-256 over `compiled`, IEEE P1363, base64url. */
  signature: string
  /** The signing key: the first 8 bytes of the SHA-256 of its SPKI, hex. */
  kid: string
}

/**
 * A placed paragraph's values, which the tools set on it: they're not in the
 * stored source.
 */
export type CompositionChildValues = {
  key: string
  bundle: string
  /** Its field values, by attribute name (`media`, `link`). */
  fields: Record<string, string>
  /** The text between its tags, for a type with a text field (a link's label). */
  text?: string
}

/** An error or a warning, where it is in the source. */
export type CompositionMessage = {
  message: string
  line?: number
  column?: number
}

/**
 * A tree's elements, placed paragraphs and components in document order:
 * depth first, a component's slots in their order. The compile route's `lines`
 * follow it.
 */
export function nodesInOrder(
  nodes: CompositionNode[],
  result: Exclude<CompositionNode, CompositionTextNode>[] = [],
): Exclude<CompositionNode, CompositionTextNode>[] {
  for (const node of nodes) {
    if (node.kind === 'text') continue
    result.push(node)
    if (node.kind === 'element') nodesInOrder(node.children, result)
    else if (node.kind === 'component') {
      for (const slot of Object.values(node.slots)) nodesInOrder(slot, result)
    }
  }
  return result
}

/** Where Nuxt's server compiles, checks and signs a source. */
export const COMPOSITION_COMPILE_ROUTE = '/api/blokkli/composition/compile'

/**
 * The compile route's answer: the signed value with the placed paragraphs'
 * values, or the errors with their lines.
 */
export type CompositionCompileResponse =
  | {
      success: true
      value: StoredComposition
      children: CompositionChildValues[]
      /**
       * The line of each element, placed paragraph and component, in the
       * order of `nodesInOrder`: for the tools' messages. Not signed.
       */
      lines: number[]
      warnings: CompositionMessage[]
    }
  | {
      success: false
      errors: CompositionMessage[]
      warnings: CompositionMessage[]
    }
