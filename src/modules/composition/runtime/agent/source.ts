import type { BlokkliApp } from '#blokkli/editor/types/app'
import { readCompiled } from '../shared/convert'
import { nodesInOrder, type CompositionNode } from '../shared/format'
import { CHILD_KEY_OPTION } from '../shared/markup'
import { scopeOf } from '../shared/scope'
import type { PlacedParagraphValues } from './children'
import {
  getCurrentChildren,
  readChildValues,
  readStored,
  type CompositionTarget,
} from './composition'

/**
 * Why a stored source can't be used: it doesn't belong to the output the page
 * shows (its `scopeOf` isn't the output's scope), or there's none.
 */
export const UNPAIRED_SOURCE =
  "The stored source doesn't belong to what the page shows (it was changed elsewhere, or is missing). Write the composition anew with update_composition, from what get_composition_html shows."

/**
 * A composition's stored source, as the backend keeps it beside the signed
 * output, with the output's tree: only if the source belongs to that output
 * (`scopeOf`), or there's none. An empty composition has an empty one.
 */
export async function readSource(
  app: BlokkliApp,
  uuid: string,
  target: CompositionTarget,
): Promise<{ source: string; tree: CompositionNode[] } | { error: string }> {
  const stored = readStored(app, uuid, target.optionKey)
  if (!stored) return { source: '', tree: [] }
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
  return { source, tree: compiled.tree }
}

/**
 * The current values of the paragraphs a composition's tree places, by key, as
 * the composition tools take them. They come with the edit state, so a media
 * dropped on the canvas or a label edited inline is there too.
 */
export function readParagraphValues(
  app: BlokkliApp,
  uuid: string,
  target: CompositionTarget,
  tree: CompositionNode[],
): PlacedParagraphValues {
  const children = getCurrentChildren(app, uuid, target.fieldName)
  const values: PlacedParagraphValues = {}
  for (const node of nodesInOrder(tree)) {
    if (node.kind !== 'child') continue
    const child = children.find(
      (item) =>
        item.bundle === node.bundle &&
        item.options?.[CHILD_KEY_OPTION] === node.key,
    )
    if (child) values[node.key] = readChildValues(app, child)
  }
  return values
}
