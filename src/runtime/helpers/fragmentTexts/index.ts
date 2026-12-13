import type { DefinitionString } from '../../../global/types/blockOptions'
import { buildTextFieldName } from '../../../global/helpers/textFieldName'
import type { FragmentTextHandle } from '../../types/definitions'

/**
 * A text of a fragment that an editor stored, as the fragment paragraph's
 * `texts` prop has it.
 */
export type FragmentTextItem = {
  key: string
  value: string

  /**
   * The text's language. A paragraph without a translation in the page's
   * language has its source's texts, which the fragment leaves out.
   */
  langcode?: string | null
}

/**
 * What the build keeps of a fragment's texts in its code: the defaults, by
 * key.
 */
export type FragmentTextDefaults = Record<string, { default: DefinitionString }>

/**
 * Gets a text's default in a language: the one for the language, else the
 * first.
 */
export function resolveTextDefault(
  definition: DefinitionString,
  langcode?: string | null,
): string {
  if (typeof definition === 'string') {
    return definition
  }
  if (langcode && Object.hasOwn(definition, langcode)) {
    return definition[langcode] ?? ''
  }
  return Object.values(definition)[0] ?? ''
}

/**
 * Gets what a fragment shows of a text: what an editor stored in the
 * language, else the default in the language.
 *
 * An item without a language counts, and without a language every item does.
 * An empty item is no item: clearing a text shows its default again.
 */
export function getFragmentText(
  items: readonly (FragmentTextItem | null | undefined)[],
  key: string,
  definition: DefinitionString,
  langcode?: string | null,
): string {
  const item = items.find(
    (item) =>
      !!item &&
      item.key === key &&
      item.value !== '' &&
      (!langcode || !item.langcode || item.langcode === langcode),
  )
  return item ? item.value : resolveTextDefault(definition, langcode)
}

/**
 * Creates the handles of a fragment's texts, by key.
 *
 * A handle is a stable object: its `value` reads the items and the language
 * each time, so templates and computeds that read it update.
 */
export function createFragmentTexts(
  defaults: FragmentTextDefaults | null | undefined,
  fieldName: string,
  getItems: () => readonly (FragmentTextItem | null | undefined)[],
  getLangcode: () => string | null | undefined,
): Record<string, FragmentTextHandle> {
  return Object.fromEntries(
    Object.entries(defaults ?? {}).map(([key, text]) => [
      key,
      Object.freeze({
        name: buildTextFieldName(fieldName, key),
        get value() {
          return getFragmentText(getItems(), key, text.default, getLangcode())
        },
      }),
    ]),
  )
}
