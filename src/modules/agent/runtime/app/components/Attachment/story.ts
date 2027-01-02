import { defineAsyncComponent, h } from '#imports'
import { defineEditorSnippet } from '#blokkli/editor/composables'
import type { Attachment } from '#blokkli/agent/app/types'

// Loaded when it's shown, as the panel is: imported here, its styles would
// load with the editor, before its reset, and lose against it in the panel
// too.
const Stage = defineAsyncComponent(() => import('./Stage.story.vue'))

const image = (width: number, height: number, name?: string): Attachment => ({
  type: 'image',
  id: `story-${width}-${height}`,
  width,
  height,
  name,
})

const text: Attachment = {
  type: 'text',
  id: 'story-text',
  content:
    '--- File: minutes.md ---\nThe council met on Tuesday. It approved the new opening hours of the swimming pool, and the prices for the season. The pool’s café stays closed until May.',
  format: 'markdown',
}

const images = [
  image(1600, 900, 'screenshot.png'),
  image(900, 1400, 'poster.jpg'),
  image(1800, 200, 'banner.png'),
  image(24, 24, 'icon.png'),
]

const stage =
  (
    attachments: Attachment[],
    options: { inverted?: boolean; isGone?: boolean } = {},
  ) =>
  () =>
    h(Stage, { attachments, ...options })

export default defineEditorSnippet({
  id: 'agent-attachment',
  label: 'Attachment',
  category: 'Agent',
  backgroundClass: '_bk_bg-mono-200',
  description:
    'What the user attaches to a message for the agent (`Attachment`): a pasted or dropped image, a long text or a text file. In the panel, a click opens it large.',
  variants: [
    {
      label: 'In the input',
      description: 'With a button that removes it. The images are of any size.',
      render: stage([...images, text]),
    },
    {
      label: 'In a message',
      render: stage([...images.slice(0, 2), text], { inverted: true }),
    },
    {
      label: 'An image that is gone',
      description:
        'The images are in the browser of the person who sent them. Another browser doesn’t have them, nor does this one after a while.',
      render: stage([image(1600, 900)], { isGone: true }),
    },
    {
      label: 'An image that is gone, in a message',
      render: stage([image(1600, 900)], { inverted: true, isGone: true }),
    },
  ],
})
