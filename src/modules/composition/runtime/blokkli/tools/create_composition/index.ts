import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  mutationResultSchema,
  parentSchema,
  positionSchema,
} from '#blokkli/agent/app/tools/schemas'
import { resolvePosition } from '#blokkli/agent/app/tools/helpers'
import {
  canWriteCompositions,
  findCompositionType,
} from '../../../agent/composition'
import { prepareWrite } from '../../../agent/write'

export default defineBlokkliAgentTool({
  name: 'create_composition',
  description:
    'Add a composition: a bespoke section written as markup (HTML elements and the paragraphs it places) and a <style> block. Call get_composition_guide first. Texts in the page language. The result lists warnings worth fixing.',
  category: 'mutation',
  prunedSummary: (r) => (r.success ? 'created composition' : 'rejected'),
  modes: ['editing'],
  lazy: true,
  isAvailable: canWriteCompositions,
  label($t) {
    return $t('aiAgentCreateCompositionRunning', 'Creating composition', {
      more: true,
    })
  },
  paramsSchema: z.object({
    source: z.string().describe('The markup, then the <style> block.'),
    parent: parentSchema.describe(
      'The parent entity to add the composition to',
    ),
    position: positionSchema,
  }),
  resultSchema: mutationResultSchema,
  requiredAdapterMethods: ['getAuthToken', 'addNewBlocks'],
  async execute(ctx, params) {
    const field = ctx.app.fields.find(params.parent.uuid, params.parent.field)
    if (!field) {
      return {
        error: `Field not found: ${params.parent.field} on entity ${params.parent.uuid}`,
      }
    }
    const target = findCompositionType(ctx.app, field.allowedBundles)
    if ('error' in target) return target

    const resolved = resolvePosition(
      ctx.app,
      params.parent.uuid,
      params.parent.field,
      params.position,
    )
    if ('error' in resolved) return resolved

    const write = await prepareWrite(ctx, target, null, params.source)
    if ('error' in write) return write

    return {
      type: 'add' as const,
      label: ctx.app.$t('aiAgentCreateCompositionDone', 'Added composition'),
      result: { warnings: write.warnings },
      apply: (adapter) =>
        adapter.addNewBlocks({
          blocks: [
            {
              bundle: target.bundle,
              blockUuid: crypto.randomUUID(),
              options: { [target.optionKey]: write.value },
              ...(target.fieldName && write.children.length
                ? { children: { [target.fieldName]: write.children } }
                : {}),
            },
          ],
          host: {
            type: params.parent.type,
            uuid: params.parent.uuid,
            fieldName: params.parent.field,
          },
          afterUuid: resolved.afterUuid,
        }),
    }
  },
})
