import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { formatItem, formatList } from '../system-prompts/helpers'

export default defineBlokkliAgentSystemPrompt({
  id: 'available-skills',
  title: 'Skills',
  weight: 900,
  scope: 'skills',
  getPrompt: (context) => {
    return formatList(
      'A skill is a set of guidelines for a kind of task. Load it with load_skills before you start such a task: the tools it needs are loaded with it. A skill stays loaded for the rest of the conversation. When its text ("# Skill: <name>") is in the conversation, don\'t load it again.',
      context.skills.map((skill) =>
        formatItem({
          id: skill.name,
          label: skill.label,
          description: skill.description,
        }),
      ),
    )
  },
})
