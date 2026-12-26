import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatContentField } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'page-context',
  title: 'This page',
  weight: 800,
  scope: 'page',
  getPrompt: ({ pageContext }) => {
    // What can change while the editor is open isn't here: this text is
    // written once for a conversation.
    const { entityType, entityUuid } = pageContext
    const lines = [
      `The page in the editor has the UUID "${entityUuid}". Its entity type is "${entityType}" and its bundle "${pageContext.entityBundle}"; the user knows this kind of page as "${pageContext.bundleLabel}".`,
      '',
      'To add a paragraph directly to the page, its parent is:',
      `{"type": ${JSON.stringify(entityType)}, "uuid": ${JSON.stringify(entityUuid)}, "field": "<field_name>"}`,
    ]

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
