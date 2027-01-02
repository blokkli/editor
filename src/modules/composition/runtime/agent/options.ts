// The composition paragraph's own options (its frame), which the agent sets in
// the same mutation as the composition.
import type { BlokkliApp } from '#blokkli/editor/types/app'
import {
  getMutatedOptionValue,
  optionValueToStorable,
  type OptionItem,
} from '#blokkli/editor/helpers/options'
import {
  getResolvedOptions,
  validateOptionValue,
} from '#blokkli/agent/app/tools/helpers'
import type { CompositionTarget } from './composition'

/** An option's value as the agent gives it. */
export type OwnOptionValue = string | boolean | number | string[]

/**
 * The options checked against the paragraph's, as the backend stores them.
 * The option that holds the composition isn't one of them: the source is.
 */
export function checkOwnOptions(
  available: OptionItem[],
  outputKey: string,
  options: Record<string, OwnOptionValue>,
): { options: Record<string, string> } | { error: string } {
  const own = available.filter((item) => item.property !== outputKey)
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(options)) {
    if (key === outputKey) {
      return {
        error: `Option "${key}" is the composition itself: write it as the source.`,
      }
    }
    const item = own.find((o) => o.property === key)
    if (!item) {
      return {
        error: `Option "${key}" is not an option of the composition paragraph. ${
          own.length
            ? `Its options: ${own.map((o) => o.property).join(', ')}.`
            : 'It has none.'
        }`,
      }
    }
    const error = validateOptionValue(key, value, item)
    if (error) return { error }
    result[key] = optionValueToStorable(item.option, value)
  }
  return { options: result }
}

/** The options for a composition of this type, or why they don't fit. */
export function resolveOwnOptions(
  app: BlokkliApp,
  target: CompositionTarget,
  options: Record<string, OwnOptionValue> | undefined,
): { options: Record<string, string> | undefined } | { error: string } {
  if (!options || !Object.keys(options).length) return { options: undefined }
  const available = getResolvedOptions(app, target.bundle, 'default', null)
  if (!available) {
    return { error: `Paragraph type not found: ${target.bundle}` }
  }
  return checkOwnOptions(available, target.optionKey, options)
}

/**
 * The value of a composition's own option: as the edit state has it, or the
 * option's default.
 */
export function readOwnOption(
  app: BlokkliApp,
  target: CompositionTarget,
  uuid: string,
  key: string,
): string | undefined {
  const item = getResolvedOptions(app, target.bundle, 'default', null)?.find(
    (o) => o.property === key,
  )
  const value = getMutatedOptionValue(
    app.state.mutatedOptions,
    uuid,
    key,
    item?.option.default,
  )
  return typeof value === 'string' ? value : undefined
}
