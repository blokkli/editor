import type { BlokkliApp } from '#blokkli/editor/types/app'
import { readCompiled } from '../shared/convert'
import { CHILD_KEY_OPTION } from '../shared/markup'
import { scopeOf } from '../shared/scope'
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
 * Why a stored source can't be used: it doesn't belong to the output the page
 * shows (its `scopeOf` isn't the output's scope), or there's none.
 */
export const UNPAIRED_SOURCE =
  "The stored source doesn't belong to what the page shows (it was changed elsewhere, or is missing). Write the composition anew with update_composition, from what get_composition_html shows."

/**
 * A composition's stored source, as the backend keeps it beside the signed
 * output: only if it belongs to that output (`scopeOf`), and without the
 * placed paragraphs' values. An empty composition has an empty one.
 */
export async function readStoredSource(
  app: BlokkliApp,
  uuid: string,
  target: CompositionTarget,
): Promise<{ source: string; scope: string | null } | { error: string }> {
  const stored = readStored(app, uuid, target.optionKey)
  if (!stored) return { source: '', scope: null }
  const compiled = readCompiled(stored.compiled)
  if (compiled === 'newer') {
    return {
      error:
        'This composition was written by a newer version of the editor: reload the page.',
    }
  }
  if (!compiled) return { error: 'The stored composition is unreadable.' }

  const load = app.adapter.getCompositionSource
  if (!load) return { error: "This site doesn't keep a composition's source." }
  let source: string | null
  try {
    source = await load(uuid)
  } catch (e) {
    return {
      error: `The source couldn't be loaded: ${e instanceof Error ? e.message : String(e)}`,
    }
  }
  if (source === null || scopeOf(source) !== compiled.scope) {
    return { error: UNPAIRED_SOURCE }
  }
  return { source, scope: compiled.scope }
}

/**
 * A composition's source as the agent reads it: the stored one, with each
 * placed paragraph's current values in its tag (its media, its link, its
 * label). They come with the edit state, so a media dropped on the canvas or
 * a label edited inline is there too.
 */
export async function readSource(
  app: BlokkliApp,
  uuid: string,
  target: CompositionTarget,
): Promise<{ source: string } | { error: string }> {
  const read = await readStoredSource(app, uuid, target)
  if ('error' in read) return read

  const children = getCurrentChildren(app, uuid, target.fieldName)
  const values: Record<string, ParagraphTagValues> = {}
  for (const tag of findParagraphTags(read.source)) {
    const bundle = bundleOf(tag.tag)
    const child = children.find(
      (item) =>
        item.bundle === bundle && item.options?.[CHILD_KEY_OPTION] === tag.key,
    )
    if (child) values[tag.key] = readChildValues(app, child)
  }
  return { source: writeParagraphValues(read.source, values) }
}
