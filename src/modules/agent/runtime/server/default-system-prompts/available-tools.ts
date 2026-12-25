import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatItems, formatModes } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'available-tools',
  title: 'Additional Tools',
  // The last of the site's sections: the list is long, and it changes with
  // every tool that does.
  weight: 10000,
  scope: 'site',
  getPrompt: (context) => {
    // Every tool that is loaded on demand, whatever is loaded by now: this
    // text is written once for a conversation. A tool is listed with what
    // it's for: its description comes when it's loaded.
    return formatItems(
      context.tools
        .filter((tool) => tool.deferred)
        .map((tool) => ({
          id: tool.name,
          label: tool.name,
          description: [
            tool.summary ?? tool.description,
            formatModes(tool.modes),
          ]
            .filter(Boolean)
            .join(' '),
        })),
      'The following tools are available but must be loaded first by calling `load_tools`. Only load tools you actually need for the current task. A tool is loaded for the rest of the conversation: once a result has loaded it, call it directly.',
    )
  },
})
