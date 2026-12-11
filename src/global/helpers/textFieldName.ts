/**
 * The pattern of a text's key: no "." (a property path, `field_link.title`)
 * and no ":" (the address). Drupal checks the same pattern
 * (`ParagraphsBlokkliTextsItem::KEY_PATTERN`).
 */
export const TEXT_KEY_PATTERN = /^[a-z]\w{0,63}$/

/**
 * Builds the field name of a text: its field and its key, `field_texts:title`.
 *
 * Each text of a field of texts (compositions, fragments) is a field of its
 * own to the editor, so everything that edits, translates or rewrites text
 * fields also handles these texts.
 */
export function buildTextFieldName(fieldName: string, key: string): string {
  return fieldName + ':' + key
}

/**
 * Splits a field name into the name of its field and, for a text of a field
 * of texts, its key.
 *
 * A property path such as `field_link.title` stays whole: it's a field to the
 * editor.
 */
export function splitFieldName(name: string): {
  field: string
  key: string | null
} {
  const index = name.indexOf(':')
  if (index === -1) {
    return { field: name, key: null }
  }
  return { field: name.slice(0, index), key: name.slice(index + 1) }
}
