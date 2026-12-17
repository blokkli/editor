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

  /**
   * A markup text as the backend filtered it, the HTML the page shows. Null
   * when the backend doesn't know the text as markup.
   */
  processed?: string | null
}

/**
 * What the build keeps of a fragment's texts in its code, by key: the
 * defaults, and which are markup.
 */
export type FragmentTextDefaults = Record<
  string,
  { default: DefinitionString; markup?: boolean }
>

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
 * Finds what an editor stored of a text in a language.
 *
 * An item without a language counts, and without a language every item does.
 * An empty item is no item: clearing a text shows its default again.
 */
function findFragmentTextItem(
  items: readonly (FragmentTextItem | null | undefined)[],
  key: string,
  langcode?: string | null,
): FragmentTextItem | undefined {
  return (
    items.find(
      (item) =>
        !!item &&
        item.key === key &&
        item.value !== '' &&
        (!langcode || !item.langcode || item.langcode === langcode),
    ) ?? undefined
  )
}

/**
 * Gets what a fragment shows of a text: what an editor stored in the
 * language, else the default in the language.
 *
 * A markup text shows what the backend filtered, never the stored value: that
 * one could hold any HTML. Without it, it shows nothing.
 */
export function getFragmentText(
  items: readonly (FragmentTextItem | null | undefined)[],
  key: string,
  definition: DefinitionString,
  langcode?: string | null,
  markup = false,
): string {
  const item = findFragmentTextItem(items, key, langcode)
  if (!item) {
    return resolveTextDefault(definition, langcode)
  }
  return markup ? (item.processed ?? '') : item.value
}

/**
 * Creates the handles of a fragment's texts, by key.
 *
 * A handle is a stable object: its `value` reads the items and the language
 * each time, so templates and computeds that read it update.
 *
 * `onUnprocessed` is called with a stored markup text that has no filtered
 * HTML: the page shows nothing for it.
 */
export function createFragmentTexts(
  defaults: FragmentTextDefaults | null | undefined,
  fieldName: string,
  getItems: () => readonly (FragmentTextItem | null | undefined)[],
  getLangcode: () => string | null | undefined,
  onUnprocessed?: (key: string, item: FragmentTextItem) => void,
): Record<string, FragmentTextHandle> {
  return Object.fromEntries(
    Object.entries(defaults ?? {}).map(([key, text]) => {
      const markup = !!text.markup
      return [
        key,
        Object.freeze({
          name: buildTextFieldName(fieldName, key),
          markup,
          get value() {
            const items = getItems()
            const langcode = getLangcode()
            if (onUnprocessed && markup) {
              const item = findFragmentTextItem(items, key, langcode)
              if (item && typeof item.processed !== 'string') {
                onUnprocessed(key, item)
              }
            }
            return getFragmentText(items, key, text.default, langcode, markup)
          },
        }),
      ]
    }),
  )
}
