import type { BlockDefinition } from '#blokkli-build/definitions'
import { COMPLEX_OPTION_TYPES } from '#blokkli-build/complex-option-types'

/**
 * A block's complex option: the option its editor overlay edits.
 */
export type BlockComplexOption = {
  /** The option's key. */
  key: string

  /** The complex option type's id. */
  dataType: string

  /** Its editor also edits a translation, in translating mode. */
  translatable: boolean
}

/**
 * The complex option of a block definition: its first `json` option with a
 * `dataType`.
 */
export function getComplexOption(
  definition: BlockDefinition | undefined,
): BlockComplexOption | undefined {
  if (!definition?.options) {
    return
  }
  for (const [key, option] of Object.entries(definition.options)) {
    if (option?.type !== 'json' || !option.dataType) continue
    return {
      key,
      dataType: option.dataType,
      translatable: !!COMPLEX_OPTION_TYPES[option.dataType]?.translatable,
    }
  }
}
