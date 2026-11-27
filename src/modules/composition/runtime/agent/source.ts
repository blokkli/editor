import type { BlokkliApp } from '#blokkli/editor/types/app'
import { readCompiled } from '../shared/convert'
import { CHILD_KEY_OPTION } from '../shared/markup'
import {
  bundleOf,
  getCurrentChildren,
  readChildValues,
  readStored,
  type CompositionTarget,
} from './composition'
import {
  findParagraphTags,
  writeParagraphValues,
  type ParagraphTagValues,
} from './tags'

/**
 * A composition's source as the agent reads it: the stored one, with each
 * placed paragraph's current values in its tag (its media, its link, its
 * label). They come with the edit state, so a media dropped on the canvas or
 * a label edited inline is there too.
 */
export function readSource(
  app: BlokkliApp,
  uuid: string,
  target: CompositionTarget,
): { source: string } | { error: string } {
  const stored = readStored(app, uuid, target.optionKey)
  if (!stored) return { source: '' }
  const compiled = readCompiled(stored.compiled)
  if (compiled === 'newer') {
    return {
      error:
        'This composition was written by a newer version of the editor: reload the page.',
    }
  }
  if (!compiled) return { error: 'The stored composition is unreadable.' }

  const children = getCurrentChildren(app, uuid, target.fieldName)
  const values: Record<string, ParagraphTagValues> = {}
  for (const tag of findParagraphTags(compiled.source)) {
    const bundle = bundleOf(tag.tag)
    const child = children.find(
      (item) =>
        item.bundle === bundle && item.options?.[CHILD_KEY_OPTION] === tag.key,
    )
    if (child) values[tag.key] = readChildValues(app, child)
  }
  return { source: writeParagraphValues(compiled.source, values) }
}
