/**
 * The fields of a translation, each with the text to translate from: the
 * original's (`sourceValue`), from the texts of the page in its source
 * language. A field has the translation as its current text, which is what
 * the user compares the new one with, and which isn't what to translate.
 *
 * A field without a text in the original gets none: it's translated from
 * the text it has.
 */
export function withSourceTexts<T extends { uuid: string; fieldName: string }>(
  fields: T[],
  sourceTexts: Array<{ uuid: string; fieldName: string; value: string }>,
): Array<T & { sourceValue?: string }> {
  const byField = new Map(
    sourceTexts.map((row) => [`${row.uuid}:${row.fieldName}`, row.value]),
  )
  return fields.map((field) => {
    const sourceValue = byField.get(`${field.uuid}:${field.fieldName}`)
    return sourceValue?.trim() ? { ...field, sourceValue } : field
  })
}
