// Which texts a fragment has, for the editor: the texts of its definition. The
// editor then edits each as `<field>:<key>`, like a composition's.

import type {
  BlockText,
  BlockTextsResolver,
} from '#blokkli/editor/providers/types'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import type { DefinitionString } from '../../../../global/types/blockOptions'
import type { FragmentDefinitionInputBase } from '../../../../global/types/definitions'
import { resolveTextDefault } from '../../../helpers/fragmentTexts'
import { resolveDefinitionString } from '../options'

export type FragmentTextsResolverContext = {
  /**
   * The bundle of fragment blocks and the entity type of blocks.
   */
  fragmentBlockBundle: string
  itemEntityType: string

  /**
   * Gets the name of the fragment a block renders, if it's a fragment block.
   */
  getFragmentName: (uuid: string) => string | undefined

  /**
   * Gets a fragment's definition by its name.
   */
  getFragmentDefinition: (
    name: string,
  ) => Pick<FragmentDefinitionInputBase, 'texts'> | undefined

  /**
   * The language of the editor's interface, for the labels.
   */
  getInterfaceLanguage: () => string

  /**
   * The language of the content, for the defaults.
   */
  getContentLanguage: () => string | undefined
}

/**
 * The resolver of fragments' texts: the texts of a fragment block's
 * definition, with their default in the content's language; nothing for any
 * other block. Read anew each time: a definition changes with hot reloading.
 */
export function fragmentTextsResolver(
  context: FragmentTextsResolverContext,
): BlockTextsResolver {
  return (block) => {
    if (
      block.type !== context.itemEntityType ||
      block.bundle !== context.fragmentBlockBundle
    ) {
      return null
    }
    const name = context.getFragmentName(block.uuid)
    if (!name) {
      return null
    }
    const texts = context.getFragmentDefinition(name)?.texts
    if (!texts) {
      return []
    }
    const interfaceLanguage = context.getInterfaceLanguage()
    const contentLanguage = context.getContentLanguage()
    return Object.entries(texts).map(
      ([key, text]): BlockText => ({
        key,
        label:
          (text.label &&
            resolveDefinitionString(text.label, interfaceLanguage)) ||
          key,
        required: !!text.required,
        default: resolveTextDefault(text.default, contentLanguage),
        ...(text.markup ? { markup: true } : {}),
      }),
    )
  }
}

/**
 * A default in a language, with the language it is in: the language's own,
 * else the first. One string is every language's.
 */
export function resolveDefaultIn(
  definition: DefinitionString,
  langcode: string,
): { value: string; langcode: string } {
  if (typeof definition === 'string') {
    return { value: definition, langcode }
  }
  if (Object.hasOwn(definition, langcode)) {
    return { value: definition[langcode] ?? '', langcode }
  }
  const [first, value] = Object.entries(definition)[0] ?? [langcode, '']
  return { value: value ?? '', langcode: first }
}

/** A fragment block with the texts of its definition. */
export type FragmentBlockTexts = {
  uuid: string
  entityType: string
  entityBundle: string
  texts: {
    /** The text's field name, `<field>:<key>`. */
    fieldName: string
    markup: boolean
    default: DefinitionString
  }[]
}

/**
 * The rows of a language as the translation flows read them: every text of a
 * fragment takes part, those that aren't stored with their default.
 *
 * A text without a row gets one with its default in the language, and the
 * language of that default (`isDefault`): a language that the defaults lack
 * gets the first one's, which translates nothing. An empty default is no text.
 * The rows of a fragment's keys that its definition lacks are left out, as the
 * page doesn't show them.
 *
 * @param rows - The rows of the language, as the adapter loads them.
 * @param langcode - The language.
 * @param fragments - The fragment blocks with texts.
 */
export function withFragmentDefaults(
  rows: TextFieldValue[],
  langcode: string,
  fragments: FragmentBlockTexts[],
): TextFieldValue[] {
  const byUuid = new Map(fragments.map((block) => [block.uuid, block]))
  const stored = new Set<string>()
  const result = rows.filter((row) => {
    const block = byUuid.get(row.uuid)
    if (!block || row.entityBundle !== block.entityBundle) {
      return true
    }
    if (!block.texts.some((text) => text.fieldName === row.fieldName)) {
      return false
    }
    stored.add(row.uuid + ':' + row.fieldName)
    return true
  })
  for (const block of fragments) {
    for (const text of block.texts) {
      if (stored.has(block.uuid + ':' + text.fieldName)) continue
      const resolved = resolveDefaultIn(text.default, langcode)
      if (!resolved.value) continue
      result.push({
        uuid: block.uuid,
        fieldName: text.fieldName,
        value: resolved.value,
        fieldType: text.markup ? 'markup' : 'plain',
        entityType: block.entityType,
        entityBundle: block.entityBundle,
        langcode: resolved.langcode,
        isDefault: true,
      })
    }
  }
  return result
}
