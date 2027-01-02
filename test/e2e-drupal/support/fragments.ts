// The fragment paragraph type that Drupal's paragraphs_blokkli_fragments ships,
// as the sandbox uses it.

/** The field of a fragment's texts. */
export const FRAGMENT_TEXTS_FIELD = 'field_blokkli_fragment_texts'

/** The name a text of a fragment is edited as: `<field>:<key>`. */
export function fragmentText(key: string): string {
  return `${FRAGMENT_TEXTS_FIELD}:${key}`
}
