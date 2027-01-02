import { defineAsyncComponent, h } from '#imports'
import { defineEditorSnippet } from '#blokkli/editor/composables'
import type { ClientPlanStep } from '#blokkli/agent/shared/types'

// Loaded when they're shown, as the panel is: imported here, their styles
// would load with the editor, before its reset, and lose against it in the
// panel too.
const Plan = defineAsyncComponent(() => import('./index.vue'))
const Stage = defineAsyncComponent(() => import('./Stage.story.vue'))

const TITLE = 'Rework the swimming pool’s page'

const step = (label: string, description: string): ClientPlanStep => ({
  label,
  description,
  status: 'pending',
})

const steps: ClientPlanStep[] = [
  step(
    'Shorten the intro',
    'Two sentences in place of five. The season’s dates stay, the building’s history goes.',
  ),
  step(
    'Give the prices a section of their own',
    'A new title **“Prices”** below the opening hours, with the table under it. The section it leaves is renamed to **“Opening hours”**.',
  ),
  step(
    'Add tips for families',
    'A list with three tips:\n\n- the children’s pool opens at 10:00\n- armbands can be borrowed at the till\n- quiet hours are from 12:00 to 13:30',
  ),
  step('Check the links', 'All 12 links. Only broken ones are changed.'),
]

/** The plan after its first step. */
const running = steps.map(
  (s, index): ClientPlanStep => ({
    ...s,
    status: index === 0 ? 'completed' : index === 1 ? 'in_progress' : 'pending',
  }),
)

const stage =
  (
    planSteps: ClientPlanStep[],
    options: {
      pendingApproval?: boolean
      narrow?: boolean
      /** The connection is lost: the plan stays, and can't be answered. */
      disconnected?: boolean
    } = {},
  ) =>
  () => {
    const canAnswer = !!options.pendingApproval && !options.disconnected
    return h(
      Stage,
      { narrow: options.narrow, planAwaitsAnswer: canAnswer },
      () =>
        h(Plan, {
          plan: { title: TITLE, steps: planSteps },
          pendingApproval: !!options.pendingApproval,
          canAnswer,
        }),
    )
  }

export default defineEditorSnippet({
  id: 'agent-plan',
  label: 'Plan',
  category: 'Agent',
  backgroundClass: '_bk_bg-mono-200',
  description:
    'The agent’s plan (`Panel/Plan`) above the input, with mock steps, at a usual sidebar’s width (400px).',
  variants: [
    {
      label: 'Waits for approval',
      description:
        'Every step’s description is in view: it’s what the user approves. “Reject” takes what is in the field as the reason, or none. The input’s row of buttons isn’t shown meanwhile.',
      render: stage(steps, { pendingApproval: true }),
    },
    {
      label: 'Waits, and the connection is lost',
      description:
        'The plan stays until the conversation is restored, and can’t be answered. The input’s row is back: its buttons say that the agent isn’t ready.',
      render: stage(steps, { pendingApproval: true, disconnected: true }),
    },
    {
      label: 'Runs',
      description: 'A step’s description opens on a click.',
      render: stage(running),
    },
    {
      label: 'A long plan',
      description:
        'The steps scroll from 40% of the window’s height on, so the two buttons stay in view.',
      render: stage([...steps, ...steps, ...steps], { pendingApproval: true }),
    },
    {
      label: 'The narrowest sidebar',
      description: 'At 280px.',
      render: stage(steps, { pendingApproval: true, narrow: true }),
    },
    {
      label: 'The narrowest sidebar: runs',
      render: stage(running, { narrow: true }),
    },
  ],
})
