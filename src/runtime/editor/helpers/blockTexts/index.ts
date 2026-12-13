// What the overlay of a block's texts saves: the texts whose value differs
// from what the input started with, in the current language.

/** A text's stored value, as the edit state has it. */
export type TextRow = {
  fieldName: string
  value: string

  /**
   * The language of the value. Without it, the value is the current
   * language's own.
   */
  langcode?: string
}

/** A text of the overlay. */
export type TextInput = {
  /** The text's field name, `<field>:<key>`. */
  name: string
  maxLength?: number
  readOnly: boolean

  /**
   * The text may be saved empty: the page then shows something else, a
   * translation's the source's text, a fragment's its default.
   */
  allowEmpty: boolean
}

/** Why a text can't be saved. */
export type TextProblem = 'empty' | 'tooLong'

/**
 * The value each text's input starts with: its own text. A translation shows
 * the source's text of a key it lacks; its row has the source's language, and
 * its input starts empty: an empty text of a translation is the source's.
 *
 * @param rows - The block's texts as the edit state has them.
 * @param sourceLanguage - The source language when editing a translation,
 *   else null.
 */
export function startValues(
  rows: TextRow[],
  sourceLanguage: string | null,
): Record<string, string> {
  const values: Record<string, string> = {}
  for (const row of rows) {
    const isFallback =
      sourceLanguage !== null &&
      row.langcode !== undefined &&
      row.langcode === sourceLanguage
    values[row.fieldName] = isFallback ? '' : row.value
  }
  return values
}

/**
 * The texts to save, in the order of the inputs: those whose value differs
 * from the start, and the confirmed ones as they are. Saving a translation's
 * text makes it up to date, also unchanged. Read-only texts are left out.
 *
 * @param confirmed - The field names of the texts confirmed as still correct.
 */
export function textsToSave(
  inputs: TextInput[],
  start: Record<string, string>,
  values: Record<string, string>,
  confirmed: ReadonlySet<string> = new Set(),
): { fieldName: string; value: string }[] {
  return inputs
    .filter((input) => !input.readOnly)
    .filter(
      (input) =>
        confirmed.has(input.name) ||
        (values[input.name] ?? '') !== (start[input.name] ?? ''),
    )
    .map((input) => ({
      fieldName: input.name,
      value: values[input.name] ?? '',
    }))
}

/**
 * What keeps changed texts from being saved, by field name. A text can't be
 * longer than its field allows, nor empty unless it allows it.
 */
export function textProblems(
  inputs: TextInput[],
  changed: { fieldName: string; value: string }[],
): Record<string, TextProblem> {
  const problems: Record<string, TextProblem> = {}
  for (const { fieldName, value } of changed) {
    const input = inputs.find((v) => v.name === fieldName)
    if (!input) continue
    if (!input.allowEmpty && value.trim() === '') {
      problems[fieldName] = 'empty'
    } else if (input.maxLength && value.length > input.maxLength) {
      problems[fieldName] = 'tooLong'
    }
  }
  return problems
}
