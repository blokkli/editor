// The composition paragraph type that Drupal's paragraphs_blokkli_composition
// ships, as the sandbox uses it.

/** The field of a composition's texts. */
export const COMPOSITION_TEXTS_FIELD = 'field_blokkli_composition_texts'

/** The name a text of a composition is edited as: `<field>:<key>`. */
export function compositionText(key: string): string {
  return `${COMPOSITION_TEXTS_FIELD}:${key}`
}

/**
 * The values of placed images, as the composition tools take them in
 * `paragraphs`: each key shows the same media item.
 */
export function placedImages(
  mediaId: string,
  ...keys: string[]
): Record<string, { contentFields: Record<string, unknown> }> {
  return Object.fromEntries(
    keys.map((key) => [
      key,
      {
        contentFields: {
          field_media: { entityType: 'media', entityId: mediaId },
        },
      },
    ]),
  )
}

/** The values of a placed link: its URI and its label. */
export function placedLink(
  key: string,
  uri: string,
  label: string,
): Record<string, { contentFields: Record<string, unknown> }> {
  return {
    [key]: { contentFields: { field_link: uri, field_title: label } },
  }
}
