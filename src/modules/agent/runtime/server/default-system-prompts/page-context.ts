import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatContentField } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'page-context',
  title: 'Current Page',
  weight: 800,
  cacheGroup: 'per-page',
  getPrompt: ({ pageContext }) => {
    // What can change while the editor is open isn't here: this text is
    // written once for a conversation.
    const lines = [
      `The page being edited has the UUID "${pageContext.entityUuid}". Its entity type is "${pageContext.entityType}" and the bundle is "${pageContext.entityBundle}", but the user refers to the bundle as "${pageContext.bundleLabel}".`,
      '',
      "The page's title, its content language, whether it is published and the edit mode can change while you work. They come with the user's messages, as the editor's state: the latest one is current.",
      '',
      '### Parent for Root-Level Paragraphs',
      '',
      'When adding paragraphs directly to the page, use this parent object:',
      '```json',
      JSON.stringify(
        {
          type: pageContext.entityType,
          uuid: pageContext.entityUuid,
          field: '<field_name>',
        },
        null,
        2,
      ),
      '```',
    ]

    // Add entity content fields if present
    if (pageContext.entityContentFields?.length) {
      lines.push(
        '',
        '## Entity Content Fields',
        '',
        `The page entity itself has the following content fields that can be read/edited using get_content_fields, update_text_fields, and replace_media_field with the entity UUID (\`${pageContext.entityUuid}\`):`,
        '',
      )
      for (const field of pageContext.entityContentFields) {
        lines.push(formatContentField(field))
      }
    }

    // Add content search tabs if present
    if (pageContext.contentSearchTabs?.length) {
      lines.push(
        '',
        '## Content Search Tabs',
        '',
        'Use the `search_content` tool with one of these tab IDs to search for content:',
        '',
      )
      for (const tab of pageContext.contentSearchTabs) {
        const typesDescription = tab.types
          .map((t) => `${t.type} (${t.bundles.join(', ')})`)
          .join(', ')
        lines.push(`- **\`${tab.id}\`** — ${tab.title}: ${typesDescription}`)
      }
    }

    // Add available analyzers if present
    if (pageContext.analyzers?.length) {
      lines.push(
        '',
        '## Available Analyzers',
        '',
        'Use `get_readability_issues` to run all readability analyzers. The following analyzers are available:',
        '',
      )
      for (const a of pageContext.analyzers) {
        const parts = [`- **\`${a.id}\`**`]
        if (a.label) parts.push(`— ${a.label}`)
        if (a.description) parts.push(`: ${a.description}`)
        lines.push(parts.join(''))
      }
    }

    return lines.join('\n')
  },
})
