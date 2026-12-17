import type { TranslationState } from '#blokkli/editor/types/state'
import type { BlockTranslation } from '#blokkli/types/field'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import { splitFieldName } from '../../../../global/helpers/textFieldName'

/**
 * Whether a block, or the page, has a translation besides the source language.
 *
 * A block has translations of its own: one that was added after the page was
 * translated, or that has no translatable values, shows its source language in
 * every translation of the page.
 *
 * @param translation - The translation state of the page.
 * @param blockTranslations - The block's translations, or null for a field of
 * the page.
 */
export function hasOtherTranslations(
  translation: TranslationState,
  blockTranslations: BlockTranslation[] | null,
): boolean {
  const source = translation.sourceLanguage
  if (!translation.isTranslatable || !source) {
    return false
  }

  if (blockTranslations) {
    return blockTranslations.some((v) => v.langcode !== source)
  }

  return !!translation.translations?.some((v) => v.exists && v.id !== source)
}

/**
 * The state of a value in a target language.
 *
 * - `missing`: no value of its own, or a copy of the source's.
 * - `outdated`: translates a source that has changed since.
 * - `translated`: up to date.
 */
export type ValueTranslationState = 'missing' | 'outdated' | 'translated'

/**
 * Gets the state of a value in a target language.
 *
 * A fragment's default translates a default: a target that is its default in
 * the target language is translated when the source is a default too, and
 * missing when the source is a text of its own.
 *
 * @param source - The value in the source language.
 * @param target - The value as the adapter loads it for the target language,
 * if it has one. A value in another language is the source's fallback, or a
 * default that the target language lacks.
 * @param targetLanguage - The target language.
 * @param isBlockOutdated - Whether the block's translation is outdated: what
 * tells when the adapter doesn't say per value.
 */
export function getValueTranslationState(
  source: Pick<TextFieldValue, 'value' | 'isDefault'>,
  target:
    | Pick<TextFieldValue, 'value' | 'langcode' | 'isOutdated' | 'isDefault'>
    | undefined,
  targetLanguage: string,
  isBlockOutdated: boolean,
): ValueTranslationState {
  if (
    !target?.value ||
    (target.langcode && target.langcode !== targetLanguage)
  ) {
    return 'missing'
  }
  if (target.isDefault) {
    return source.isDefault ? 'translated' : 'missing'
  }
  if (target.value === source.value) {
    return 'missing'
  }
  return (target.isOutdated ?? isBlockOutdated) ? 'outdated' : 'translated'
}

/**
 * Whether auto-translation translates a value.
 *
 * A text of a field of texts is translated only when it is missing or
 * outdated: each text knows whether its source changed. Every other value is
 * translated, as its block's translation is outdated as a whole.
 *
 * @param source - The value in the source language.
 * @param target - The value as the adapter loads it for the target language.
 * @param targetLanguage - The target language.
 * @param isBlockOutdated - Whether the block's translation is outdated.
 */
export function needsAutoTranslation(
  source: TextFieldValue,
  target: TextFieldValue | undefined,
  targetLanguage: string,
  isBlockOutdated: boolean,
): boolean {
  if (splitFieldName(source.fieldName).key === null) {
    return true
  }
  return (
    getValueTranslationState(
      source,
      target,
      targetLanguage,
      isBlockOutdated,
    ) !== 'translated'
  )
}
