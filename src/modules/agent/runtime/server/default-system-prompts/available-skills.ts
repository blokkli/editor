import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatItems } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'available-skills',
  title: 'Available Skills',
  weight: 900,
  scope: 'skills',
  getPrompt: (context) => {
    return formatItems(
      context.skills.map((s) => ({
        id: s.name,
        label: s.label,
        description: s.description,
      })),
      'You can load detailed guidelines using the `load_skills` tool. Use skills when the task requires following specific rules or guidelines. Load skills when you feel they help you achieve a goal or when the user mentions it. A skill is loaded for the rest of the conversation: when its text ("# Skill: <name>") is in the conversation, don\'t load it again.',
    )
  },
})
