import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { models } from '#blokkli-build/agent-client'
import { takesImages } from '#blokkli/agent/shared/models'
import { canPrepareImages } from '#blokkli/agent/app/helpers/images/prepare'
import {
  canTakeScreenshots,
  takeScreenshots,
} from '#blokkli/agent/app/helpers/screenshot/capture'
import { screenshotsText } from '#blokkli/agent/app/helpers/screenshot/resultText'
import { DEVICES } from '#blokkli/agent/app/helpers/screenshot/sheet'

export default defineBlokkliAgentTool({
  name: 'take_screenshot',
  summary:
    'Screenshots of the page as visitors see it, on a phone, a tablet or a desktop.',
  description:
    "Take screenshots of the page as a visitor sees it now, with every change of this editing session: the browser's window on a phone (390 × 844 px), a tablet (768 × 1024 px) or a desktop (1280 × 900 px). With `paragraph` the window is scrolled to that paragraph, and shows it with what is around it; without, the screenshot starts at the top of the page. Several screens come as one picture, side by side from left to right, each one window further down the page: every screen is what a visitor sees at that scroll position. One picture holds up to 6 screens of a phone, 3 of a tablet, 2 of a desktop; `skip` starts further down for the rest. The result says for each screen which paragraphs are in it and where, and what was measured (content wider than the window). The pictures come with the result. Animations are shown at their end. It can't click: a closed accordion, another tab or a dialog isn't shown. Use it when how something looks is the question or was changed (a layout, colours, spacing, a text over an image, a table on a phone), and to find the paragraph that a user describes by where it is. Not after a change of wording. After a fix, look again to see that it worked, at most three times for one request: then say what is left.",
  category: 'query',
  lazy: true,
  // Also where the user can't edit: the preview loads the page's state as
  // the editor does.
  modes: ['editing', 'readonly', 'translating', 'review'],
  // What the site decides. What the browser can do is checked when it runs:
  // every user of a site has the same tools.
  isAvailable: () => takesImages(models),
  label($t) {
    return $t('aiAgentTakeScreenshotRunning', 'Looking at the page', {
      more: true,
    })
  },
  paramsSchema: z.object({
    devices: z
      .array(z.enum(['phone', 'tablet', 'desktop']))
      .min(1)
      .max(3)
      .describe(
        'The devices to take a screenshot on: one picture each. Only those the question is about.',
      ),
    paragraph: z
      .string()
      .optional()
      .describe(
        'UUID of a paragraph to scroll to. Without `screens`, as many screens as show all of it.',
      ),
    screens: z
      .number()
      .int()
      .min(1)
      .max(6)
      .optional()
      .describe('How many screens, from the start downwards. Default: one.'),
    skip: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('Start this many screens further down.'),
  }),
  resultSchema: z.object({
    screenshots: z.string(),
  }),
  async execute(ctx, params) {
    // Drawing a frame into a canvas is new in browsers, and an image's name
    // needs a page served over https.
    if (!canTakeScreenshots() || !canPrepareImages()) {
      return {
        error:
          "This browser can't take screenshots of the page. Tell the user if they asked for one, and don't call this tool again in this conversation.",
        denied: true as const,
      }
    }
    const { state, $t } = ctx.app
    if (params.paragraph && !state.getFieldListItem(params.paragraph)) {
      return { error: `Paragraph not found: ${params.paragraph}` }
    }
    // The preview's address is the editor's.
    const address = window.location.pathname + window.location.search
    if (!address.includes('blokkliEditing')) {
      return { error: "The page isn't open in the editor." }
    }
    const devices = [...new Set(params.devices)].map((name) => DEVICES[name])
    try {
      const { sheets, notTaken } = await takeScreenshots({
        src: address.replace('blokkliEditing', 'blokkliPreview'),
        devices,
        paragraph: params.paragraph,
        screens: params.screens,
        skip: params.skip ?? 0,
      })
      return {
        label: $t('aiAgentTakeScreenshotDone', 'Looked at the page'),
        result: {
          screenshots: screenshotsText(sheets, {
            bundleOf: (uuid) => state.getFieldListItem(uuid)?.bundle,
            paragraph: params.paragraph,
            screens: params.screens,
            skip: params.skip,
            notTaken,
          }),
        },
        // In the order of the result's text, which names them by it.
        images: sheets.map(({ canvas, device }) => ({
          source: canvas,
          name: $t('aiAgentScreenshotName', 'Screenshot (@width × @height)')
            .replace('@width', String(device.width))
            .replace('@height', String(device.height)),
        })),
        affectedUuids: params.paragraph ? [params.paragraph] : [],
      }
    } catch (error) {
      return { error: (error as Error).message }
    }
  },
})
