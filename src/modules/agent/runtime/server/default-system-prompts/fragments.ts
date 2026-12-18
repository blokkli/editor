import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatItems } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'fragments',
  title: 'Available Fragments',
  weight: 820,
  cacheGroup: 'per-page',
  getPrompt: (context) => {
    return formatItems(
      context.pageContext.fragments.map((f) => ({
        id: f.name,
        label: f.label,
        description: f.description,
      })),
      "Fragments are content components from the frontend's code that can be added to the page (in the edit mode \"editing\"). Some have texts that users change: get_content_fields lists a placed fragment's texts (`<field>:<key>`, each with a label), update_text_fields changes them. A text that isn't stored shows the fragment's default (`isDefault`).",
    )
  },
})
