import type { BlokkliApp } from '#blokkli/editor/types/app'
import { fragmentBlockBundle, itemEntityType } from '#blokkli-build/config'
import { splitFieldName } from '../../../../global/helpers/textFieldName'

/**
 * Whether a block is a fragment whose texts the "fragment-texts" overlay
 * edits: its definition has texts, and the adapter can save them.
 */
export function opensFragmentTexts(
  app: Pick<BlokkliApp, 'types' | 'adapter'>,
  block: { uuid: string; bundle: string },
): boolean {
  if (
    block.bundle !== fragmentBlockBundle ||
    !app.adapter.updateFieldValueBatched
  ) {
    return false
  }
  return app.types
    .getEditableFields({
      type: itemEntityType,
      uuid: block.uuid,
      bundle: block.bundle,
    })
    .some((field) => splitFieldName(field.name).key !== null)
}
