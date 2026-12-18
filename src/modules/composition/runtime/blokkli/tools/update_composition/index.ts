import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  mutationResultSchema,
  optionValueSchema,
} from '#blokkli/agent/app/tools/schemas'
import {
  canWriteCompositions,
  findComposition,
} from '../../../agent/composition'
import { measureAt, prepareWrite } from '../../../agent/write'
import { placeOf } from '../../../editor/measure'
import { resolveOwnOptions } from '../../../agent/options'
import { paragraphsSchema } from '../../../agent/schemas'

export default defineBlokkliAgentTool({
  name: 'update_composition',
  description:
    'Replace the whole source of a composition paragraph. For changes to parts of it, use edit_composition instead. Keep the key of each paragraph you keep: a paragraph whose key changes is replaced by a new one. A text the source no longer refers to is deleted, in every language. The result lists warnings worth fixing.',
  category: 'mutation',
  prunedSummary: (r) => (r.success ? 'updated composition' : 'rejected'),
  modes: ['editing'],
  lazy: true,
  isAvailable: canWriteCompositions,
  label($t) {
    return $t('aiAgentUpdateCompositionRunning', 'Updating composition', {
      more: true,
    })
  },
  paramsSchema: z.object({
    uuid: z.string().describe('UUID of the composition paragraph'),
    source: z.string().describe('The whole new source'),
    texts: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        'Texts to write, by key, in the page language: every new key the source refers to, those to change, and those that change between plain and markup. HTML for a markup text (v-html). The others keep their text',
      ),
    paragraphs: paragraphsSchema,
    options: z
      .record(z.string(), optionValueSchema)
      .optional()
      .describe(
        "The composition paragraph's own options, by key: its frame (get_composition_guide names the option and its values). Those left out stay as they are.",
      ),
  }),
  resultSchema: mutationResultSchema,
  requiredAdapterMethods: ['getAuthToken', 'updateComposition'],
  async execute(ctx, params) {
    const target = findComposition(ctx.app, params.uuid)
    if ('error' in target) return target
    const own = resolveOwnOptions(ctx.app, target, params.options)
    if ('error' in own) return own

    const write = await prepareWrite(
      ctx,
      target,
      params.uuid,
      params.source,
      params.texts ?? {},
      params.paragraphs ?? {},
      measureAt(
        ctx.app,
        placeOf(ctx.app, params.uuid),
        target.bundle,
        params.uuid,
        own.options,
      ),
    )
    if ('error' in write) return write

    return {
      type: 'options' as const,
      label: ctx.app.$t('aiAgentUpdateCompositionDone', 'Updated composition'),
      result: {
        warnings: write.warnings,
        ...(write.note ? { note: write.note } : {}),
      },
      affectedUuids: [params.uuid],
      apply: (adapter) =>
        adapter.updateComposition({
          uuid: params.uuid,
          optionKey: target.optionKey,
          value: write.value,
          source: write.source,
          fieldName: target.fieldName ?? '',
          children: write.children,
          textKeys: write.textKeys,
          texts: write.texts,
          options: own.options,
        }),
    }
  },
})
