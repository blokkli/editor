import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatItem, formatList } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'search',
  // `search_content` names the list of tabs by this title.
  title: 'Search',
  weight: 830,
  scope: 'page',
  // Not the editor's analyzers (`pageContext.analyzers`): no tool runs them,
  // but for the readability one, and a list of them reads as what a tool
  // checked.
  getPrompt: ({ pageContext }) => {
    return formatList(
      'search_content searches one of these tabs:',
      (pageContext.contentSearchTabs ?? []).map((tab) =>
        formatItem({
          id: tab.id,
          label: tab.title,
          description: tab.types
            .map((type) => `${type.type} (${type.bundles.join(', ')})`)
            .join(', '),
        }),
      ),
    )
  },
})
