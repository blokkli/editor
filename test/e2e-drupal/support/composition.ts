// The composition paragraph type that Drupal's paragraphs_blokkli_composition
// ships, as the sandbox uses it.

/** The field of a composition's texts. */
export const COMPOSITION_TEXTS_FIELD = 'field_blokkli_composition_texts'

/** The name a text of a composition is edited as: `<field>:<key>`. */
export function compositionText(key: string): string {
  return `${COMPOSITION_TEXTS_FIELD}:${key}`
}
