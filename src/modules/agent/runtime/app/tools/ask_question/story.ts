import { defineAsyncComponent, h } from '#imports'
import { defineEditorSnippet } from '#blokkli/editor/composables'
import type { ConversationItem } from '#blokkli/agent/app/types'
import type { AskQuestionParams } from './index'

// Loaded when it's shown, as the panel loads the card: imported here, its
// styles would load with the editor, before its reset, and lose against it in
// the panel too.
const Stage = defineAsyncComponent(() => import('./Stage.story.vue'))

type Option = AskQuestionParams['options'][number]

// The conversation that led to the question. The ids only have to differ.
let count = 0
const base = () => ({ id: `story-question-${++count}`, timestamp: 0 })

const history = (prompt: string, read: string): ConversationItem[] => [
  { ...base(), type: 'user', content: prompt },
  {
    ...base(),
    type: 'tool',
    callId: `call-question-${count}`,
    tool: 'story_tool',
    label: read,
    status: 'success',
  },
]

const stage =
  (
    prompt: string,
    read: string,
    question: string,
    options: Option[],
    settings: { multiSelect?: boolean; narrow?: boolean } = {},
  ) =>
  () =>
    h(Stage, {
      history: history(prompt, read),
      narrow: settings.narrow,
      params: {
        question,
        options,
        multiSelect: !!settings.multiSelect,
      },
    })

const LIBRARY = {
  prompt: 'In the waste table, polystyrene goes to the depot now.',
  read: 'Searched the page',
  question:
    'The table comes from the library. Where should I change the entry for polystyrene?',
}

const libraryOptions: Option[] = [
  {
    label: 'In the library',
    description:
      'The change shows on every page that uses the table. I tell you how to make it.',
  },
  {
    label: 'On this page only',
    description:
      'The table is detached from the library and changed here. Later changes in the library no longer reach this page.',
  },
]

const REVIEW = {
  prompt: 'Check the page. What should be better?',
  read: 'Checked the page',
  question: 'Which of the findings should I fix?',
}

const reviewOptions: Option[] = [
  {
    label: 'The table’s header',
    description:
      'The first row of the prices becomes the header, so that a screen reader announces the columns.',
  },
  {
    label: 'Subheadings',
    description: 'The three bold lines in the text become titles of their own.',
  },
  {
    label: 'The repeated sentence',
    description:
      'The children’s area is introduced three times. The sentence in the intro goes.',
  },
  {
    label: 'The season ticket’s link',
    description: 'It leads to an example address. I need the right one.',
  },
]

export default defineEditorSnippet({
  id: 'agent-ask-question',
  label: 'Question',
  category: 'Agent',
  backgroundClass: '_bk_bg-mono-200',
  description:
    'The card of `ask_question` below the conversation, with mock questions, at a usual sidebar’s width (400px). An option has a label and may have a description.',
  variants: [
    {
      label: 'One answer, options with a description',
      description:
        'The label is what the user picks, the description what it means. “None of the above” is added to every question with one answer, and opens a field.',
      render: stage(
        LIBRARY.prompt,
        LIBRARY.read,
        LIBRARY.question,
        libraryOptions,
      ),
    },
    {
      label: 'Several answers, options with a description',
      render: stage(
        REVIEW.prompt,
        REVIEW.read,
        REVIEW.question,
        reviewOptions,
        { multiSelect: true },
      ),
    },
    {
      label: 'Options without a description',
      description: 'As a question was before, with short labels.',
      render: stage(
        'Add two questions to the FAQ: the parking permit, the dog and the waste stickers.',
        'Read the page',
        'You name three topics and ask for two questions. Which two should I add?',
        [
          { label: 'Parking permit and waste stickers' },
          { label: 'Parking permit and dog registration' },
          { label: 'Dog registration and waste stickers' },
        ],
      ),
    },
    {
      label: 'Only some options have a description',
      render: stage(
        'Build the programme’s section, with the link to its PDF.',
        'Searched the media library',
        'I can’t find the programme’s PDF in the media library. What should the link do?',
        [
          {
            label: 'Leave the link out',
            description:
              'I build the section without it. Ask me to add it once the PDF is uploaded.',
          },
          {
            label: 'Link to the file anyway',
            description: 'The link may lead nowhere.',
          },
          { label: 'Wait until I have uploaded the PDF' },
        ],
      ),
    },
    {
      label: 'Long labels without a description',
      description:
        'What the model wrote while a label was all an option had: the explanation is part of the label.',
      render: stage(LIBRARY.prompt, LIBRARY.read, LIBRARY.question, [
        {
          label:
            'Change it in the library (shows on every page that uses the table; I tell you how)',
        },
        {
          label:
            'On this page only: detach the table from the library and change it here (later changes in the library no longer arrive)',
        },
      ]),
    },
    {
      label: 'A long question',
      description:
        'The model’s reasoning is part of the question, which is the card’s title.',
      render: stage(
        'The section below the numbers looks unbalanced on a desktop. What do you think?',
        'Looked at the page',
        'By “the section below the numbers” you surely mean “Then and now”. I see it too: the text’s column is centred on the image, so the heading begins some 80 px below the image’s top and the quote ends well above its bottom. That leaves a hole at the top left, and the text seems to float beside the larger image. How should I change it?',
        [
          {
            label: 'Flush at the top and the bottom',
            description:
              'The heading at the image’s top, the quote at its bottom. This is what I would do.',
          },
          {
            label: 'Flush at the top only',
            description: 'All of the text begins at the image’s top.',
          },
          { label: 'Change nothing for now' },
        ],
      ),
    },
    {
      label: 'The narrowest sidebar',
      description: 'At 280px.',
      render: stage(
        LIBRARY.prompt,
        LIBRARY.read,
        LIBRARY.question,
        libraryOptions,
        { narrow: true },
      ),
    },
    {
      label: 'The narrowest sidebar: several answers',
      render: stage(
        REVIEW.prompt,
        REVIEW.read,
        REVIEW.question,
        reviewOptions,
        { multiSelect: true, narrow: true },
      ),
    },
  ],
})
