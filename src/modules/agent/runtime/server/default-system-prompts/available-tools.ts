import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatModeMark, formatToolGroups } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'available-tools',
  // `load_tools` names the list by this title.
  title: 'Tools to load',
  // The last of the site's sections: the list is long, and it changes with
  // every tool that does.
  weight: 10000,
  scope: 'site',
  getPrompt: (context) => {
    // Every tool that is loaded on demand, whatever is loaded by now: this
    // text is written once for a conversation.
    const tools = context.tools.filter((tool) => tool.deferred)
    if (!tools.length) return null

    return [
      "You have these tools only after loading them with load_tools, by name: a tool's parameters come with the result. Load what the task at hand needs. A skill loads the tools it needs. A loaded tool stays loaded for the rest of the conversation.",
      // A tool's line: its name and what it's for. Its description and its
      // parameters come when it's loaded.
      ...formatToolGroups(tools, (tool) => formatModeMark(tool.modes)),
    ].join('\n\n')
  },
})
