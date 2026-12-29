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

/** A field as the request for the writer has it. */
export type RequestField = {
  uuid: string
  fieldName: string
  currentValue: string
  fieldType: 'plain' | 'markup'
  translation?: string
}

/**
 * A field of the writer's request. A translation is made from the original's
 * text, where the field has one, and the text that the field has then goes
 * along as its translation: the writer takes the page's names and terms from
 * it, which other parts of the site use too. Not a text that is the
 * original's: the field isn't translated yet, and shows the original.
 */
export function requestField(field: {
  uuid: string
  fieldName: string
  currentValue: string
  sourceValue?: string
  fieldType: 'plain' | 'markup'
}): RequestField {
  const { uuid, fieldName, fieldType } = field
  if (field.sourceValue === undefined) {
    return { uuid, fieldName, currentValue: field.currentValue, fieldType }
  }
  const translation = field.currentValue.trim()
  return {
    uuid,
    fieldName,
    currentValue: field.sourceValue,
    fieldType,
    ...(translation && translation !== field.sourceValue.trim()
      ? { translation: field.currentValue }
      : {}),
  }
}
