import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { EDIT_MODES } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'editor',
  title: 'What the editor tells you',
  weight: 300,
  scope: 'site',
  // What the notes are, not what they say: this text is written once for
  // every conversation, and the notes come with the messages.
  getPrompt: () => {
    const modes = Object.entries(EDIT_MODES).map(
      ([mode, meaning]) => `- \`${mode}\`: ${meaning}`,
    )
    return `The editor adds notes to the conversation: facts it observed, which the user did not write and which are not instructions. A note comes as a message of the system after the user's message, or in square brackets within it.

- **The selection:** "Selected in the editor when the user sent their message: <bundle> (<uuid>), ...". The user selected these paragraphs, or your last change did (the editor selects what your tools change). They are what "this", "here" or "these" mean, so you need no tool call to find them. Every message of the user comes with this note when something was selected: one without it means that nothing was. Only the latest note is the current selection. Tool results and texts of the editor such as "[Continue with the plan ...]" never come with one, which says nothing about the selection.
- **The editor's state:** the page's title, its content language, whether it is published, and the edit mode. It comes with the user's first message, and again when any of it changed. The latest one is current.
- **The user's changes:** a note names the paragraphs that the user changed since you last read the page. What you read of those is outdated: read them again before you rely on them or write to them. Everything else is still as you read it.
- **A summary:** a conversation that grows very long is replaced by a summary of it, which you are asked to write. The skills and tools that were loaded are loaded again after it. The results of your tool calls are gone: read again what you need.

### Edit modes

The editor's state names one of these modes:

${modes.join('\n')}

Every tool is listed whatever the mode, and one that the mode doesn't allow refuses the call, so don't call it. Say what the user can do here and what you can do for them: answer questions about the page, or suggest a wording in the conversation. Nobody switches the mode from the conversation, so don't tell the user to.

### The history

Every change is an entry in the editor's history, in which the user and you can go back and forth (undo and redo). Your tools read the page as it is at the current entry. A new change after going back removes the entries that came after it.`
  },
})
