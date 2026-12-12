import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  canWriteCompositions,
  findComposition,
  getCurrentChildren,
  readStored,
  tagOf,
} from '../../../agent/composition'
import { cleanParagraphHtml } from '../../../agent/html'
import { readCompiled } from '../../../shared/convert'
import { CHILD_KEY_OPTION } from '../../../shared/markup'

export default defineBlokkliAgentTool({
  name: 'get_composition_html',
  description:
    "Get the rendered HTML of the paragraphs a composition places (its images and links), as the page shows them now: their elements and classes, to select in the composition's CSS. Texts are shortened.",
  category: 'query',
  volatile: true,
  lazy: true,
  prunedSummary: (r) => `HTML of ${r.children?.length ?? 0} paragraphs`,
  modes: ['editing', 'readonly', 'translating', 'review'],
  isAvailable: canWriteCompositions,
  label($t) {
    return $t(
      'aiAgentGetCompositionHtmlRunning',
      "Reading the composition's markup",
      { more: true },
    )
  },
  paramsSchema: z.object({
    uuid: z.string().describe('UUID of the composition paragraph'),
  }),
  resultSchema: z.object({
    children: z.array(
      z.object({
        key: z.string(),
        tag: z.string().describe('Its tag in the source (ParagraphImage)'),
        html: z
          .string()
          .describe("Its rendered HTML; empty when it isn't rendered"),
      }),
    ),
  }),
  execute(ctx, params) {
    const target = findComposition(ctx.app, params.uuid)
    if ('error' in target) return target
    // The classes it renders carry the scope (but the site's): the agent gets
    // its own names.
    const stored = readStored(ctx.app, params.uuid, target.optionKey)
    const compiled = stored ? readCompiled(stored.compiled) : null
    const scope = compiled && compiled !== 'newer' ? compiled.scope : ''
    const children = getCurrentChildren(
      ctx.app,
      params.uuid,
      target.fieldName,
    ).flatMap((child) => {
      const key = child.options?.[CHILD_KEY_OPTION]
      if (typeof key !== 'string') return []
      const element = ctx.app.dom.registeredBlocks.value[child.uuid]
      return [
        {
          key,
          tag: tagOf(child.bundle),
          html: element ? cleanParagraphHtml(element, scope) : '',
        },
      ]
    })
    return {
      label: ctx.app.$t(
        'aiAgentGetCompositionHtmlDone',
        "Read the composition's markup",
      ),
      result: { children },
      affectedUuids: [params.uuid],
    }
  },
})
