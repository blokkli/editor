import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import { getValueTranslationState } from '#blokkli/editor/helpers/translations'

/**
 * A text of the page in its source language, beside the text that the same
 * field has in the language that is open.
 */
export type SourceLanguageText = {
  uuid: string
  fieldName: string
  /** The text in the source language. Empty: only the translation has one. */
  source: string
  /** The text in the open language. Left out: the field has no translation. */
  translation?: string
  untranslated?: true
  translationOutdated?: true
}

const keyOf = (row: { uuid: string; fieldName: string }) =>
  `${row.uuid}:${row.fieldName}`

/**
 * The texts of the source language, each with its translation, as the
 * editor's own translation views tell them apart
 * (`getValueTranslationState()`): a field without a text of its own in the
 * language, or with a copy of the source's, has no translation.
 *
 * In the order of the source language's texts, then the texts that only the
 * translation has.
 *
 * @param source - The texts as the adapter loads them for the source language.
 * @param target - The same for the language that is open.
 * @param language - The language that is open.
 * @param isBlockOutdated - Whether the editor marks the translation of the
 * paragraph with this UUID as outdated: what tells where the adapter doesn't
 * say it per text.
 */
export function pairTexts(
  source: TextFieldValue[],
  target: TextFieldValue[],
  language: string,
  isBlockOutdated: (uuid: string) => boolean,
): SourceLanguageText[] {
  const targets = new Map(target.map((row) => [keyOf(row), row]))
  const texts: SourceLanguageText[] = []
  const paired = new Set<string>()

  for (const row of source) {
    const key = keyOf(row)
    paired.add(key)
    const translation = targets.get(key)
    const state = getValueTranslationState(
      row,
      translation,
      language,
      isBlockOutdated(row.uuid),
    )
    const { uuid, fieldName } = row
    if (state === 'missing' || !translation) {
      // A field without a text in either language says nothing.
      if (row.value.trim()) {
        texts.push({ uuid, fieldName, source: row.value, untranslated: true })
      }
      continue
    }
    texts.push({
      uuid,
      fieldName,
      source: row.value,
      translation: translation.value,
      ...(state === 'outdated' ? { translationOutdated: true as const } : {}),
    })
  }

  // A text that only the translation has: not the source language's value as
  // a fallback, nor a default.
  for (const row of target) {
    if (paired.has(keyOf(row)) || !row.value.trim() || row.isDefault) continue
    if (row.langcode && row.langcode !== language) continue
    texts.push({
      uuid: row.uuid,
      fieldName: row.fieldName,
      source: '',
      translation: row.value,
    })
  }

  return texts
}
