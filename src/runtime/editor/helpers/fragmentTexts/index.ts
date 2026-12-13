// Which texts a fragment has, for the editor: the texts of its definition. The
// editor then edits each as `<field>:<key>`, like a composition's.

import type {
  BlockText,
  BlockTextsResolver,
} from '#blokkli/editor/providers/types'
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
