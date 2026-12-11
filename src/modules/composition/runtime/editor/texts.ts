// Which texts a composition paragraph has, for the editor: its compiled tree's
// references, plain or markup. The editor then edits each as `<field>:<key>`,
// a markup text in a frame.

import type { BlokkliApp } from '#blokkli/editor/types/app'
import type {
  BlockText,
  BlockTextsResolver,
} from '#blokkli/editor/providers/types'
import { itemEntityType } from '#blokkli-build/config'
import { components } from '#blokkli-build/composition-definitions'
import { findComposition, readStored } from '../agent/composition'
import { readCompiled } from '../shared/convert'
import { collectTexts } from '../shared/texts'

/**
 * The resolver of compositions' texts: a composition paragraph's references,
 * labelled with their key; nothing for any other block. Read from the stored
 * option as the edit state has it, without its signature: what the editor
 * may edit, Drupal checks again.
 */
export function compositionTextsResolver(app: BlokkliApp): BlockTextsResolver {
  // By the signed text: the same tree has the same texts.
  const cache = new Map<string, BlockText[]>()
  return (block) => {
    if (block.type !== itemEntityType) return null
    const target = findComposition(app, block.uuid)
    if ('error' in target) return null
    const stored = readStored(app, block.uuid, target.optionKey)
    if (!stored) return []
    const cached = cache.get(stored.compiled)
    if (cached) return cached
    const compiled = readCompiled(stored.compiled)
    const texts =
      compiled && compiled !== 'newer'
        ? collectTexts(compiled.tree, components).map(
            ({ key, role, required }): BlockText => ({
              key,
              label: key,
              required,
              ...(role === 'markup' ? { markup: true } : {}),
            }),
          )
        : []
    cache.set(stored.compiled, texts)
    return texts
  }
}
