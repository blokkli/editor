import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatItem, formatList } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'fragments',
  title: 'Fragments',
  weight: 820,
  scope: 'pageType',
  getPrompt: (context) => {
    return formatList(
      "Fragments are components from the website's code that can be added to the page (in the edit mode \"editing\"). Some have texts that users change: get_content_fields lists a placed fragment's texts (`<field>:<key>`, each with a label), update_text_fields changes them. A text that isn't stored shows the fragment's default (`isDefault`).",
      context.pageContext.fragments.map((fragment) =>
        formatItem({
          id: fragment.name,
          label: fragment.label,
          description: fragment.description,
        }),
      ),
    )
  },
})
