import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatItem, formatList } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'search-and-checks',
  // `search_content` names the list of tabs by this title.
  title: 'Search and checks',
  weight: 830,
  scope: 'page',
  // What two tools take or run on this page: each list is the page's.
  getPrompt: ({ pageContext }) => {
    const tabs = formatList(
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
    const checks = formatList(
      'get_readability_issues runs these checks:',
      (pageContext.analyzers ?? []).map((analyzer) =>
        formatItem({
          id: analyzer.id,
          label: analyzer.label,
          description: analyzer.description,
        }),
      ),
    )

    return [tabs, checks].filter(Boolean).join('\n\n') || null
  },
})
