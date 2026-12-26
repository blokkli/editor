import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { components, tokens } from '#blokkli-build/composition-definitions'
import { reservedIds } from '#blokkli-build/composition-config'
import { componentGuides, site } from '#blokkli-build/composition-guide'
import { writeGuide } from '../../../agent/guide'
import {
  findTextsField,
  getChildTypes,
  writeDenied,
} from '../../../agent/composition'

export default defineBlokkliAgentTool({
  name: 'get_composition_guide',
  summary: 'The guide to writing compositions.',
  description:
    "Get the guide to compositions: what the markup may hold, the site's paragraphs a composition places (images, links), the rules of its CSS, the design tokens, the breakpoints and the site's own conventions. Call it once before you write a composition, and again after the conversation was replaced by a summary: the guide is gone with its messages then.",
  category: 'query',
  lazy: true,
  modes: ['editing', 'readonly', 'translating', 'review'],
  label($t) {
    return $t('aiAgentGetCompositionGuideRunning', 'Reading the style guide', {
      more: true,
    })
  },
  paramsSchema: z.object({}),
  resultSchema: z.object({ guide: z.string() }),
  execute(ctx) {
    // The guide is only for writing.
    const denied = writeDenied(ctx.app)
    if (denied) return denied

    return {
      label: ctx.app.$t(
        'aiAgentGetCompositionGuideDone',
        'Read the style guide',
      ),
      result: {
        guide: writeGuide({
          tokens,
          types: getChildTypes(ctx.app),
          reservedIds,
          site,
          components,
          componentGuides,
          textsField: findTextsField(ctx.app),
        }),
      },
    }
  },
})
