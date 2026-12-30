import type { BlockBundleBlockField } from '../../shared/types'
import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatContentField, formatName } from '../system-prompts/helpers'

/**
 * A field of the page that holds paragraphs: its name, the types it takes
 * (of those the list of types has) and how many.
 */
function fieldLine(field: BlockBundleBlockField, types: Set<string>): string {
  const name = formatName(field.name, field.label)
  const takes = field.allowedBundles.filter((bundle) => types.has(bundle))
  return [
    `- ${field.readOnly ? `${name}, read-only` : name}:`,
    takes.length ? `takes ${takes.join(', ')}.` : 'takes none of the types.',
    field.cardinality > 0
      ? `At most ${field.cardinality} ${field.cardinality === 1 ? 'paragraph' : 'paragraphs'}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export default defineBlokkliAgentSystemPrompt({
  id: 'page-context',
  title: 'This page',
  weight: 800,
  scope: 'page',
  getPrompt: ({ pageContext }) => {
    // What can change while the editor is open isn't here: this text is
    // written once for a conversation.
    const { entityType, entityUuid, sourceLanguage } = pageContext
    // The language that is open comes with the messages. This one stays, and
    // says whether that is a translation: the edit mode of a user who can't
    // edit doesn't.
    const source = sourceLanguage
      ? ` Its source language is "${sourceLanguage}": with another content language, a translation of the page is open.`
      : ''
    const lines = [
      `The page in the editor has the UUID "${entityUuid}". Its entity type is "${entityType}" and its bundle "${pageContext.entityBundle}"; the user knows this kind of page as "${pageContext.bundleLabel}".${source}`,
    ]

    // The fields by name, so that an add to the page needs no read: the
    // model listed the page's paragraphs before each one, for the name.
    const fields = pageContext.entityParagraphFields
    if (fields.length) {
      const types = new Set(pageContext.bundles.map((bundle) => bundle.id))
      lines.push(
        '',
        'Paragraphs go directly into these fields of the page:',
        '',
        ...fields.map((field) => fieldLine(field, types)),
      )

      // Both kinds of parent, as the tools take them: the tools' parameters
      // only say what a parent's parts are.
      const intro =
        'You name where a paragraph goes by its parent, and need no call to look one up.'
      const paragraph = `{"type": ${JSON.stringify(pageContext.itemEntityType)}, "uuid": "<the paragraph's UUID>", "field": "<field_name>"}`
      const writable = fields.find((field) => !field.readOnly)
      if (writable) {
        lines.push(
          '',
          `${intro} Directly in the page, the parent is the page with one of these fields:`,
          `{"type": ${JSON.stringify(entityType)}, "uuid": ${JSON.stringify(entityUuid)}, "field": ${JSON.stringify(writable.name)}}`,
          "Inside another paragraph, it's that paragraph with one of its bundle's paragraph fields:",
          paragraph,
        )
      } else {
        lines.push(
          '',
          `${intro} Inside another paragraph, the parent is that paragraph with one of its bundle's paragraph fields:`,
          paragraph,
        )
      }
    }

    if (pageContext.entityContentFields?.length) {
      lines.push(
        '',
        "The page has content fields of its own. Read and change them as a paragraph's, with the page's UUID:",
        '',
        ...pageContext.entityContentFields.map(formatContentField),
      )
    }

    return lines.join('\n')
  },
})
