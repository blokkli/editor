import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { EDIT_MODE_DESCRIPTIONS } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'edit-modes',
  title: 'Edit Modes',
  weight: 650,
  cacheGroup: 'static',
  getPrompt: () => {
    const modes = Object.entries(EDIT_MODE_DESCRIPTIONS).map(
      ([mode, description]) => `- **\`${mode}\`**: ${description}`,
    )
    return [
      "The editor is in one of these modes. The editor's state that comes with the user's messages names the current one, and says when it changes:",
      '',
      ...modes,
      '',
      'Every tool is listed whatever the mode. A tool that the current mode does not allow refuses the call and says so: do not call it, and tell the user what the mode allows instead.',
    ].join('\n')
  },
})
