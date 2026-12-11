// A composition's texts for the agent: what the source refers to, what is
// stored, and what a write sends.

import type { BlokkliApp } from '#blokkli/editor/types/app'
import { splitFieldName } from '../../../../global/helpers/textFieldName'
import type { CompositionMessage, CompositionTextRole } from '../shared/format'

/**
 * The texts of a composition in the editor's language, by key: what the page
 * shows, a translation's missing ones from the source.
 */
export function readTexts(
  app: BlokkliApp,
  uuid: string,
  textsField: string | null,
): Record<string, string> {
  const texts: Record<string, string> = {}
  if (!textsField) return texts
  for (const row of app.fieldValue.getTextFieldValues()) {
    if (row.uuid !== uuid) continue
    const { field, key } = splitFieldName(row.fieldName)
    if (field === textsField && key !== null && row.value) {
      texts[key] = row.value
    }
  }
  return texts
}

/** The languages, other than the editor's, the page has a translation in. */
export function getOtherTranslations(app: BlokkliApp): string[] {
  const { translations, availableLanguages } = app.state.translation.value
  const current = app.context.value.language
  return (translations ?? [])
    .filter((t) => t.exists && t.id !== current)
    .map((t) => availableLanguages?.find((l) => l.id === t.id)?.name ?? t.id)
}

/** What a write stores of a composition's texts. */
export type TextsWrite = {
  /** The keys the source refers to, with their role, stored beside it. */
  textKeys: Record<string, CompositionTextRole>
  /** The texts to write in the editor's language, by key. */
  texts: Record<string, string>
  warnings: CompositionMessage[]
}

/**
 * Checks the texts of a write against the keys its source refers to.
 *
 * Refused: a text no reference uses, and a reference without a text (given,
 * or stored before). An empty text given removes the stored one. A key the
 * source no longer refers to loses its text, in every language: a warning.
 *
 * @param textKeys - The keys the new source refers to.
 * @param given - The texts the agent gave.
 * @param stored - The texts stored now, in the editor's language.
 * @param textsField - The type's field of texts; null when it has none.
 * @param otherTranslations - The other languages the page has.
 */
export function checkTexts(
  textKeys: Record<string, CompositionTextRole>,
  given: Record<string, string>,
  stored: Record<string, string>,
  textsField: string | null,
  otherTranslations: string[],
): TextsWrite | { errors: CompositionMessage[] } {
  const keys = Object.keys(textKeys)
  if (!textsField && (keys.length || Object.keys(given).length)) {
    return {
      errors: [
        {
          message:
            "this type of composition has no texts: write the text into the markup instead of {{ texts.… }}, and don't pass texts",
        },
      ],
    }
  }

  const errors: CompositionMessage[] = []
  for (const key of Object.keys(given)) {
    if (!Object.hasOwn(textKeys, key)) {
      errors.push({
        message: `the text "${key}" has no reference in the source: refer to it as texts.${key}, or leave it out`,
      })
    }
  }
  for (const key of keys) {
    const text = Object.hasOwn(given, key)
      ? given[key]
      : Object.hasOwn(stored, key)
        ? stored[key]
        : undefined
    if (!text) {
      errors.push({
        message: `the source refers to texts.${key}, which has no text: give it in texts`,
      })
    }
  }
  if (errors.length) return { errors }

  const removed = Object.keys(stored).filter(
    (key) => !Object.hasOwn(textKeys, key),
  )
  const also = otherTranslations.length
    ? `, also in ${otherTranslations.join(', ')}`
    : ''
  return {
    textKeys,
    texts: given,
    warnings: removed.map((key) => ({
      message: `the source no longer refers to texts.${key}: its text is deleted in every language${also}`,
    })),
  }
}
