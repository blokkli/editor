import { defineAsyncComponent, h } from '#imports'
import { defineEditorSnippet } from '#blokkli/editor/composables'
import type { ConversationItem } from '#blokkli/agent/app/types'
import type { AskQuestionParams } from './index'

// Loaded when it's shown, as the panel loads the card: imported here, its
// styles would load with the editor, before its reset, and lose against it in
// the panel too.
const Stage = defineAsyncComponent(() => import('./Stage.story.vue'))

type Question = AskQuestionParams['questions'][number]
type Option = Question['options'][number]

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
    questions: Question[],
    settings: { narrow?: boolean } = {},
  ) =>
  () =>
    h(Stage, {
      history: history(prompt, read),
      narrow: settings.narrow,
      params: { questions },
    })

/** A question with one answer, unless it says otherwise. */
const ask = (
  header: string,
  question: string,
  options: Option[],
  multiSelect = false,
): Question => ({ header, question, options, multiSelect })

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

const BALANCE = {
  prompt:
    'The section below the numbers looks unbalanced on a desktop. What do you think?',
  read: 'Looked at the page',
  finding:
    'By “the section below the numbers” you surely mean “Then and now”. I see it too: the text’s column is centred on the image, so the heading begins some 80 px below the image’s top and the quote ends well above its bottom. That leaves a hole at the top left, and the text seems to float beside the larger image.',
  ask: 'How should I change it?',
}

const balanceOptions: Option[] = [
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
]

const FAQ = {
  prompt:
    'Shorten the two intros and add FAQ entries for the parking permit, the dog and the waste stickers.',
  read: 'Read the page',
}

const faqQuestions: Question[] = [
  {
    header: 'Dog registration',
    question:
      'The page already has the entry “Do I have to register my dog?”. What should happen with it?',
    multiSelect: false,
    options: [
      { label: 'Keep it as it is' },
      {
        label: 'Write it anew',
        description: 'I replace the entry, with the facts it has now.',
      },
    ],
  },
  {
    header: 'Missing facts',
    question:
      'I have no facts on the parking permit and the waste stickers: prices, deadlines, where to get them. How should I write these two entries?',
    multiSelect: false,
    options: [
      {
        label: 'I give you the facts',
        description: 'I wait for them, and add the two entries then.',
      },
      {
        label: 'In general words',
        description: 'Without prices, deadlines or addresses.',
      },
      { label: 'Leave them out for now' },
    ],
  },
]

// Stored questions of the model test, in the proposed shape: German, as the
// production project's.
const QUOTE = {
  prompt:
    'Füge am Ende der Seite das Zitat des Gemeinderats ein, mit farbigem Balken links und grosser Schrift.',
  read: 'Seite gelesen',
}

const quoteQuestion: Question = {
  header: 'Zitat einfügen',
  question:
    'Einen individuell gestalteten Abschnitt (mit farbigem Balken links) kann ich nicht erstellen: Dafür fehlt deinem Benutzerkonto die Berechtigung. Soll ich das Zitat stattdessen mit einem normalen Element am Ende der Seite einfügen? Den farbigen Balken und die grosse Schrift kann ich dabei nicht garantieren.',
  multiSelect: false,
  options: [
    {
      label: 'Als Text mit Zitat-Formatierung',
      description:
        'Darunter «Gemeinderat Blockingen». Das Aussehen gibt die Website vor.',
    },
    {
      label: 'Als hervorgehobene Box',
      description: 'Das Zitat als Titel, «Gemeinderat Blockingen» dazu.',
    },
    { label: 'Nichts einfügen' },
  ],
}

const ATTRACTIVE = {
  prompt: 'Mach die Seite attraktiver.',
  read: 'Seite geprüft',
}

const attractiveQuestions: Question[] = [
  {
    header: 'Reihenfolge',
    question:
      'Die Bilder kommen erst nach Öffnungszeiten und Preisen. Soll ich die Seite umstellen?',
    multiSelect: false,
    options: [
      {
        label: 'Bilder nach oben',
        description: 'Die Galerie direkt unter den Einleitungstext.',
      },
      {
        label: 'Zuerst das Angebot',
        description:
          '«Was Sie erwartet» und die Galerie vor Öffnungszeiten und Eintritt.',
      },
      { label: 'Reihenfolge lassen' },
    ],
  },
  {
    header: 'Texte',
    question: 'Welche Texte soll ich lebendiger formulieren?',
    multiSelect: true,
    options: [
      { label: 'Einleitung' },
      { label: '«Was Sie erwartet»' },
      {
        label: 'Baderegeln',
        description: 'Als zusammenhängender Abschnitt statt als Liste.',
      },
    ],
  },
  {
    header: 'Neuer Abschnitt',
    question:
      'Ein gestalteter Abschnitt mit den Höhepunkten (50-Meter-Bahnen, Steg, Sprungturm, Kinderbereich) würde der Seite oben einen Blickfang geben. Er braucht etwa eine Bildschirmhöhe, und die Öffnungszeiten rutschen entsprechend nach unten. Soll ich ihn ergänzen?',
    multiSelect: false,
    options: [
      { label: 'Ja, ganz oben' },
      { label: 'Ja, nach den Öffnungszeiten' },
      { label: 'Nein' },
    ],
  },
]

export default defineEditorSnippet({
  id: 'agent-ask-question',
  label: 'Question',
  category: 'Agent',
  backgroundClass: '_bk_bg-mono-200',
  description:
    'The card of `ask_question` below the conversation, with mock questions, at a usual sidebar’s width (400px). A question has a header, which is the card’s title, and is itself text: it says what the agent found, too. An option has a label and may have a description. After the answer, the conversation’s row has a line per question: its header and the answer.',
  variants: [
    {
      label: 'One answer, options with a description',
      description:
        'The label is what the user picks, the description what it means. “None of the above” is added to every question with one answer, and opens a field.',
      render: stage(LIBRARY.prompt, LIBRARY.read, [
        ask('Table from the library', LIBRARY.question, libraryOptions),
      ]),
    },
    {
      label: 'Several answers, options with a description',
      render: stage(REVIEW.prompt, REVIEW.read, [
        ask('Findings', REVIEW.question, reviewOptions, true),
      ]),
    },
    {
      label: 'A long question',
      description:
        'What the agent found is part of the question: text in the card, below the header.',
      render: stage(BALANCE.prompt, BALANCE.read, [
        ask(
          'Text beside the image',
          `${BALANCE.finding} ${BALANCE.ask}`,
          balanceOptions,
        ),
      ]),
    },
    {
      label: 'A long question in German',
      description: 'The longest question of the model test’s stored runs.',
      render: stage(QUOTE.prompt, QUOTE.read, [quoteQuestion]),
    },
    {
      label: 'Two questions in one call',
      description:
        'A question at a time, with its place in the header. “Back” and “Next” are grey: “Back” is disabled at the first question, “Next” until the question has an answer. The last question has the green “Confirm” in place of “Next”.',
      render: stage(FAQ.prompt, FAQ.read, faqQuestions),
    },
    {
      label: 'Three questions of different heights',
      description:
        'One answer, several answers, and a long question: the card’s height changes from question to question.',
      render: stage(ATTRACTIVE.prompt, ATTRACTIVE.read, attractiveQuestions),
    },
    {
      label: 'Options without a description',
      description: 'As a question was before, with short labels.',
      render: stage(
        'Add two questions to the FAQ: the parking permit, the dog and the waste stickers.',
        'Read the page',
        [
          ask(
            'FAQ entries',
            'You name three topics and ask for two questions. Which two should I add?',
            [
              { label: 'Parking permit and waste stickers' },
              { label: 'Parking permit and dog registration' },
              { label: 'Dog registration and waste stickers' },
            ],
          ),
        ],
      ),
    },
    {
      label: 'Only some options have a description',
      render: stage(
        'Build the programme’s section, with the link to its PDF.',
        'Searched the media library',
        [
          ask(
            'Link to the programme',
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
        ],
      ),
    },
    {
      label: 'Long labels without a description',
      description:
        'What the model wrote while a label was all an option had: the explanation is part of the label.',
      render: stage(LIBRARY.prompt, LIBRARY.read, [
        ask('Table from the library', LIBRARY.question, [
          {
            label:
              'Change it in the library (shows on every page that uses the table; I tell you how)',
          },
          {
            label:
              'On this page only: detach the table from the library and change it here (later changes in the library no longer arrive)',
          },
        ]),
      ]),
    },
    {
      label: 'The narrowest sidebar',
      description: 'At 280px.',
      render: stage(
        LIBRARY.prompt,
        LIBRARY.read,
        [ask('Table from the library', LIBRARY.question, libraryOptions)],
        { narrow: true },
      ),
    },
    {
      label: 'The narrowest sidebar: several answers',
      render: stage(
        REVIEW.prompt,
        REVIEW.read,
        [ask('Findings', REVIEW.question, reviewOptions, true)],
        { narrow: true },
      ),
    },
    {
      label: 'The narrowest sidebar: three questions',
      render: stage(ATTRACTIVE.prompt, ATTRACTIVE.read, attractiveQuestions, {
        narrow: true,
      }),
    },
  ],
})
