// What the compiler writes and the renderer reads: the format of a compiled,
// signed composition. No imports outside this folder.

/**
 * The newest version: the renderer reads every version up to it, converting
 * older ones. The compiler writes the oldest that holds its tree
 * (`formatVersionOf`).
 */
export const COMPOSITION_FORMAT_VERSION = 3

/**
 * A text's key (`texts.title`): the key of the paragraph's field of texts
 * that holds its words. The same pattern as the editor's and Drupal's.
 */
export const TEXT_KEY_PATTERN = /^[a-z]\w{0,63}$/

/**
 * The attributes that take a text (`:title="texts.note"`): the others are
 * structure, not words.
 */
export const TEXT_ATTRIBUTES = ['title', 'aria-label']

/**
 * What a text is to the structure: plain text, or markup (`v-html`), HTML in
 * the format of the paragraph's field of texts.
 */
export type CompositionTextRole = 'plain' | 'markup'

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

/**
 * A text of the paragraph (`{{ texts.title }}`): its words aren't signed, they
 * come from the paragraph's field of texts, in the page's language. The whole
 * content of its element, which editors then edit.
 */
export type CompositionReferenceNode = { kind: 'reference'; key: string }

/**
 * A markup text of the paragraph (`<div v-html="texts.intro" />`): HTML in the
 * format of the paragraph's field of texts, which the backend filters. The
 * only child of its element, a container (`MARKUP_CONTAINERS`), which editors
 * then edit.
 */
export type CompositionMarkupNode = { kind: 'markup'; key: string }

export type CompositionElementNode = {
  kind: 'element'
  tag: string
  attrs?: Record<string, string>
  /** The attributes whose value is a text (`TEXT_ATTRIBUTES`): their keys. */
  texts?: Record<string, string>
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
  /** The props of type `text` whose value is a text: their keys. */
  texts?: Record<string, string>
  class?: string
  id?: string
  style?: CompositionStyle
  slots: Record<string, CompositionNode[]>
}

export type CompositionNode =
  | CompositionTextNode
  | CompositionReferenceNode
  | CompositionMarkupNode
  | CompositionElementNode
  | CompositionChildNode
  | CompositionComponentNode

/**
 * A rule of the CSS. Its selector is written without the scope's prefix: the
 * renderer starts each part of it with the scope attribute. Its classes carry
 * the scope already (`.intro-<scope>`).
 */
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

/**
 * A compiled composition, as the renderer and the tools read it: the signed
 * text decoded (`readCompiled`). The source isn't in it: it's stored beside
 * it, for the editor only, and its `scopeOf` is the scope.
 */
export type CompiledComposition = {
  version: number
  /** The value of the wrapper's `data-bkc`: `scopeOf` the stored source. */
  scope: string
  tree: CompositionNode[]
  css: CompositionCssNode[]
}

/**
 * A node as the signed text writes it, short, as every page view loads it:
 *
 * - text: the string;
 * - a text of the paragraph: `['$', key]`, also as the value of an attribute
 *   or a prop;
 * - a markup text of the paragraph: `['$h', key]`;
 * - element: `[tag, attrs?, ...children]`, the attributes with `class`, `id`
 *   and `style` (`prop:value;…`) among them;
 * - placed paragraph: `['#key', bundle, { class?, id?, imageStyle? }?]`;
 * - component: `['@Name', props, { slot: nodes }, { class?, id?, style? }?]`.
 */
export type EncodedNode = string | unknown[]

/**
 * A CSS node as the signed text writes it: a rule `[selector, 'prop:value;…']`,
 * an at-rule `['@name', params, children]`.
 */
export type EncodedCssNode =
  | [string, string]
  | [string, string, EncodedCssNode[]]

/** What's signed: `JSON.stringify` of this. */
export type EncodedComposition = {
  version: number
  scope: string
  tree: EncodedNode[]
  css: EncodedCssNode[]
}

/** The option's value: the compiled composition and its signature. */
export type StoredComposition = {
  /**
   * `JSON.stringify(EncodedComposition)`. A string inside the option's JSON,
   * so its bytes stay whatever re-encodes the option.
   */
  compiled: string
  /** ECDSA P-256 with SHA-256 over `compiled`, IEEE P1363, base64url. */
  signature: string
  /** The signing key: the first 8 bytes of the SHA-256 of its SPKI, hex. */
  kid: string
  /**
   * The boxes of its images, measured by the editor when it wrote the
   * composition (`CompositionMeasured`). Not signed: read with `readMeasured`.
   */
  measured?: unknown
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

/** An element, a placed paragraph or a component. */
export type CompositionTagNode = Exclude<
  CompositionNode,
  CompositionTextNode | CompositionReferenceNode | CompositionMarkupNode
>

/**
 * A tree's elements, placed paragraphs and components in document order:
 * depth first, a component's slots in their order. The compile route's `lines`
 * follow it.
 */
export function nodesInOrder(
  nodes: CompositionNode[],
  result: CompositionTagNode[] = [],
): CompositionTagNode[] {
  for (const node of nodes) {
    if (
      node.kind === 'text' ||
      node.kind === 'reference' ||
      node.kind === 'markup'
    ) {
      continue
    }
    result.push(node)
    if (node.kind === 'element') nodesInOrder(node.children, result)
    else if (node.kind === 'component') {
      for (const slot of Object.values(node.slots)) nodesInOrder(slot, result)
    }
  }
  return result
}

/** Whether a tree has a markup text, at any depth. */
function hasMarkup(nodes: CompositionNode[]): boolean {
  return nodes.some(
    (node) =>
      node.kind === 'markup' ||
      (node.kind === 'element' && hasMarkup(node.children)) ||
      (node.kind === 'component' &&
        Object.values(node.slots).some((slot) => hasMarkup(slot))),
  )
}

/**
 * The version the compiler writes for a tree: the oldest that holds it. A
 * tree without markup texts is version 2, so that a renderer from before them
 * (a tab opened before a deploy) still renders it.
 */
export function formatVersionOf(tree: CompositionNode[]): number {
  return hasMarkup(tree) ? 3 : 2
}

/** Where Nuxt's server compiles, checks and signs a source. */
export const COMPOSITION_COMPILE_ROUTE = '/api/blokkli/composition/compile'

/**
 * The compile route's message when it has no private key (503). The CLI tells
 * it by these words from other 503s, such as Nuxt's dev server starting.
 */
export const COMPOSITION_NO_KEY_MESSAGE =
  'No key to sign compositions is configured.'

/**
 * The compile route's answer: the signed value with the placed paragraphs'
 * values, or the errors with their lines.
 */
export type CompositionCompileResponse =
  | {
      success: true
      value: StoredComposition
      /**
       * The source as stored, beside the value: without the placed
       * paragraphs' field values.
       */
      source: string
      children: CompositionChildValues[]
      /** The texts the source refers to, by key: its keys of the field of texts. */
      texts: Record<string, CompositionTextRole>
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
