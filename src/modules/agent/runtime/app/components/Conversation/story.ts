import { h } from '#imports'
import { defineEditorSnippet } from '#blokkli/editor/composables'
import type {
  ActiveItem,
  ConversationItem,
  ConversationNotice,
} from '#blokkli/agent/app/types'
import type { AgentErrorType } from '#blokkli/agent/shared/types'
import Stage from './Stage.story.vue'

// A mock conversation's items. The ids only have to differ.
let count = 0
const base = () => ({ id: `story-${++count}`, timestamp: 0 })

const user = (content: string): ConversationItem => ({
  ...base(),
  type: 'user',
  content,
})

const assistant = (content: string): ConversationItem => ({
  ...base(),
  type: 'assistant',
  content,
})

const tool = (
  label: string,
  status: 'success' | 'error' = 'success',
): ConversationItem => ({
  ...base(),
  type: 'tool',
  callId: `call-${count}`,
  tool: 'story_tool',
  label,
  status,
})

/** A tool's row with the images that the tool returned. */
const toolWithImages = (
  label: string,
  sizes: [width: number, height: number, name: string][],
): ConversationItem => ({
  ...base(),
  type: 'tool',
  callId: `call-${count}`,
  tool: 'story_tool',
  label,
  status: 'success',
  images: sizes.map(([width, height, name]) => ({
    type: 'image',
    id: `story-${width}-${height}`,
    width,
    height,
    name,
  })),
})

const serverTool = (
  name: 'load_skills' | 'create_plan' | 'complete_plan_step' | 'plan_completed',
  label: string,
): ConversationItem => ({ ...base(), type: 'server_tool', tool: name, label })

const notice = (
  name: ConversationNotice,
  reason?: string,
): ConversationItem => ({
  ...base(),
  type: 'notice',
  notice: name,
  ...(reason ? { reason } : {}),
})

const error = (errorType: AgentErrorType): ConversationItem => ({
  ...base(),
  type: 'error',
  errorType,
})

const activeTool = (label: string): ActiveItem => ({
  ...base(),
  type: 'tool',
  callId: `call-${count}`,
  tool: 'story_tool',
  label,
  status: 'active',
})

const stage = (props: InstanceType<typeof Stage>['$props']) => () =>
  h(Stage, props)

/** A turn as most are: a text, a few tools, the reply. */
const turn: ConversationItem[] = [
  user('Add a section about the opening hours below the intro.'),
  assistant('I’ll look at the page first.'),
  tool('Read the page structure'),
  serverTool('load_skills', 'Opening hours'),
  tool('Added 2 paragraphs'),
  assistant(
    'Done. Below the intro there is now:\n\n- a title, **Opening hours**\n- a table with the hours of the town hall\n\nThe hours are the ones of the contact page. Should the holidays go in as well?',
  ),
]

/** A turn in which the model looks at the page. */
const looked: ConversationItem[] = [
  user('Is the table of the opening hours easy to read on a phone?'),
  toolWithImages('Took 2 screenshots', [
    [2400, 844, 'Phone'],
    [2572, 900, 'Desktop'],
  ]),
  assistant(
    'On a phone, the last column is cut off: the table is wider than the screen. On a desktop it fits.',
  ),
]

export default defineEditorSnippet({
  id: 'agent-conversation',
  label: 'Conversation',
  category: 'Agent',
  backgroundClass: '_bk_bg-mono-200',
  description:
    'The agent panel’s conversation (`Conversation`), with mock items: the user’s messages, the assistant’s texts and tool rows (which join into one bubble), the server’s rows, notices and errors. Shown at a usual sidebar’s width (400px); the sidebar is between 280px and 480px wide.',
  variants: [
    {
      label: 'A turn',
      description:
        'The user’s message, then the assistant’s texts, its tools and a skill it loaded, as one bubble.',
      render: stage({ history: turn }),
    },
    {
      label: 'A plan',
      description: 'The rows of a plan’s steps, between the tools.',
      render: stage({
        history: [
          user('Rework the page: shorter intro, an FAQ, and check the links.'),
          serverTool('create_plan', 'Rework the page'),
          tool('Rewrote 1 text'),
          serverTool('complete_plan_step', 'Shorten the intro'),
          tool('Added 4 paragraphs'),
          serverTool('complete_plan_step', 'Add an FAQ'),
          tool('Checked 12 links'),
          serverTool('plan_completed', 'Rework the page'),
          assistant(
            'All three steps are done. Two links were broken; I fixed both.',
          ),
        ],
      }),
    },
    {
      label: 'A tool runs',
      description: 'The active item: a tool that hasn’t returned yet.',
      render: stage({
        history: turn.slice(0, 3),
        activeItem: activeTool('Adding 2 paragraphs'),
      }),
    },
    {
      label: 'A tool with images',
      description:
        'What a tool returned for the model to look at, below its row: here two screenshots, of six screens of a phone and of two of a desktop. A click opens one large.',
      render: stage({ history: looked }),
    },
    {
      label: 'A tool with images that are gone',
      description:
        'In another browser than the one the conversation was held in, or after a while.',
      render: stage({ history: looked, imagesGone: true }),
    },
    {
      label: 'Thinking',
      description:
        'While the model writes: without a label, and with the label of the tool whose call it writes.',
      render: () =>
        h('div', [
          h(Stage, { history: turn.slice(0, 1), isThinking: true }),
          h('br'),
          h(Stage, {
            history: turn.slice(0, 3),
            isThinking: true,
            thinkingLabel: 'Creating composition…',
          }),
        ]),
    },
    {
      label: 'Notice: the conversation was summarised',
      description:
        'A marker, drawn as a rule: between the messages the server has only a summary of and the message it went on with.',
      render: stage({
        history: [
          ...turn,
          notice('conversation_summarised'),
          user('Yes, add the holidays.'),
          tool('Updated 1 paragraph'),
          assistant('The holidays are in the table now.'),
        ],
      }),
    },
    {
      label: 'Notice: the connection was lost',
      description:
        'What interrupted the user’s task is a box. Here at the conversation’s end, after it came back at its last saved state.',
      render: stage({ history: [...turn, notice('connection_lost')] }),
    },
    {
      label: 'Notice: a reply was cut off',
      description: 'After a reply that reached the output limit.',
      render: stage({
        history: [
          user('Write out the whole council report as one text.'),
          assistant(
            'Here is the report.\n\n**1. Finances.** The town closed the year with a surplus of 1.2 million francs, mostly from higher tax income. The council proposes to use it for the school’s renovation, which was put off twice, and to',
          ),
          notice('reply_cut_off'),
        ],
      }),
    },
    {
      label: 'Notice: the assistant stopped, responses too long',
      description:
        'After two responses in a row that reached the output limit inside a tool call: the calls were never made, so there are no rows of them.',
      render: stage({
        history: [
          user('Build a landing page for the summer festival.'),
          assistant('I’ll build it as one composition.'),
          assistant('That was too long. I’ll try once more.'),
          notice('calls_cut_off'),
        ],
      }),
    },
    {
      label: 'Notice: the assistant stopped, attempts failed',
      description:
        'After five responses in a row without a tool call that succeeded.',
      render: stage({
        history: [
          user('Move the gallery above the intro.'),
          assistant('I’ll move it.'),
          tool('Move paragraphs', 'error'),
          tool('Move paragraphs', 'error'),
          assistant('That didn’t work. I’ll try another way.'),
          tool('Rearrange paragraphs', 'error'),
          tool('Move paragraphs', 'error'),
          tool('Move paragraphs', 'error'),
          notice('calls_failed'),
        ],
      }),
    },
    {
      label: 'Notice: the provider declined the request',
      description:
        'In place of a reply: the provider’s safeguards declined the request, and what was shown of a reply is removed. The message stays, to be rephrased.',
      render: stage({
        history: [
          ...turn,
          user('Write a text about how the town’s network is secured.'),
          notice('refused'),
        ],
      }),
    },
    {
      label: 'Notice: the user stopped the response',
      description:
        'A row at the response’s end: after a text, after its tools, and before the response had anything to show.',
      render: stage({
        history: [
          user('Translate the page into French.'),
          assistant('I’ll start with the titles, then the longer'),
          notice('stopped'),
          user('Only the titles, please.'),
          assistant('Just the titles, then.'),
          tool('Read the page text'),
          tool('Updated 2 paragraphs'),
          notice('stopped'),
          user('And the leads.'),
          notice('stopped'),
        ],
      }),
    },
    {
      label: 'Notice: the user rejected a plan',
      description:
        'A row after the plan’s: with what they wrote as the reason, from which the agent goes on, and without one, where its turn ends.',
      render: stage({
        history: [
          user('Rework the swimming pool’s page.'),
          serverTool('create_plan', 'Rework the swimming pool’s page'),
          notice(
            'plan_rejected',
            'Leave the prices where they are.\nAnd keep the building’s history.',
          ),
          serverTool('create_plan', 'Rework the page, without the prices'),
          notice('plan_rejected'),
        ],
      }),
    },
    {
      label: 'Errors',
      description:
        'A request that failed (with “Retry”), and an item of a stored conversation that the panel can’t read.',
      render: stage({
        history: [
          user('Translate the page into French.'),
          tool('Read the page text'),
          error('overloaded'),
          user('Translate the page into French.'),
          assistant('I’ll start with the titles.'),
          { ...base(), type: 'unknown' },
        ],
      }),
    },
    {
      label: 'The narrowest sidebar',
      description: 'Every notice, at 280px.',
      render: stage({
        narrow: true,
        history: [
          user('Add a section about the opening hours.'),
          assistant('Done: a title and a table, below the intro.'),
          notice('conversation_summarised'),
          user('Write out the whole council report.'),
          assistant('Here is the report. The town closed the year with a'),
          notice('reply_cut_off'),
          user('Move the gallery above the intro.'),
          tool('Move paragraphs', 'error'),
          notice('calls_failed'),
          notice('calls_cut_off'),
          notice('connection_lost'),
          user('Write a text about how the town’s network is secured.'),
          notice('refused'),
          user('Translate the page into French.'),
          assistant('I’ll start with the titles, then the longer'),
          notice('stopped'),
          serverTool('create_plan', 'Rework the swimming pool’s page'),
          notice('plan_rejected', 'Leave the prices where they are.'),
        ],
      }),
    },
  ],
})
