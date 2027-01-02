import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatItem, formatList } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'search',
  // `search_content` names the list of tabs by this title.
  title: 'Search',
  weight: 830,
  scope: 'pageType',
  // Not the editor's checks: `get_page_issues` names the ones it ran in its
  // result. A list of them here would be the project's, in the language of
  // the user's interface.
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
