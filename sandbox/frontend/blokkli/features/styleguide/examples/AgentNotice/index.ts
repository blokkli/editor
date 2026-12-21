import { h } from '#imports'
import { defineEditorSnippet } from '#blokkli/editor/composables'
import Candidates from './Candidates.vue'

/**
 * TEMPORARY: the looks to pick the conversation's notice from. Delete this
 * example (and its line in the registry) once the look is decided.
 */
export default defineEditorSnippet({
  id: 'example-agent-notice',
  label: 'Notice: candidates',
  category: 'Agent',
  backgroundClass: '_bk_bg-mono-200',
  description:
    'Three looks for the lines that are neither the user’s nor the assistant’s (a summarised conversation, a lost connection, a turn that the server ended, a reply that was cut off). Each shows the same conversation at 280px and at 400px.',
  variants: [
    {
      label: 'A. Box in the panel’s shapes (built)',
      description:
        'The shape of the error row: rounded, the icon on the left. A marker (the summary) is outlined, what interrupted the user’s task is yellow.',
      render: () => h(Candidates, { look: 'box' }),
    },
    {
      label: 'B. Line',
      description:
        'As chat apps show system messages: a rule with the icon, the text centred below it, no box.',
      render: () => h(Candidates, { look: 'line' }),
    },
    {
      label: 'C. The editor’s InfoBox',
      description:
        'The component the editor uses for its notices elsewhere, small: a bar on the left, the icon on the right.',
      render: () => h(Candidates, { look: 'infobox' }),
    },
  ],
})
