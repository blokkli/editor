// The paragraph's texts as the renderer shows them: the words by key, and the
// field name that marks an element for editing. No build imports: tested on
// its own.

import type { CompositionNode } from '../../shared/format'
import type { CompositionPropValue, CompositionText } from '../../types'

/** The words of the paragraph's texts, by key, and the field that holds them. */
export type RenderedTexts = {
  /** A text the field doesn't have is empty. */
  get: (key: string) => string
  /** The field name of a text, for `v-blokkli-editable`; none to not mark it. */
  nameOf: (key: string) => string | undefined
}

/**
 * The texts from the paragraph's words (a map: a key can be any identifier,
 * `constructor` too) and its field of texts; without the field, nothing is
 * marked.
 */
export function renderedTexts(
  words: ReadonlyMap<string, string>,
  textsField: string,
): RenderedTexts {
  return {
    get: (key) => words.get(key) ?? '',
    nameOf: (key) => (textsField ? `${textsField}:${key}` : undefined),
  }
}

/**
 * A text prop's value for its render component: a text of the paragraph by
 * its key, or the literal (or the default) without a name.
 */
export function textProp(
  texts: RenderedTexts,
  value: CompositionPropValue | undefined,
  key: string | undefined,
): CompositionText | undefined {
  if (key !== undefined) {
    const name = texts.nameOf(key)
    return name ? { name, value: texts.get(key) } : { value: texts.get(key) }
  }
  return value === undefined ? undefined : { value: String(value) }
}

/**
 * The field name an element is marked with: when its whole content is a text
 * of the paragraph, so editors edit it where it is.
 */
export function markedName(
  texts: RenderedTexts,
  children: CompositionNode[],
): string | undefined {
  const only = children.length === 1 ? children[0] : undefined
  return only?.kind === 'reference' ? texts.nameOf(only.key) : undefined
}
