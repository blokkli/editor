import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  mutationResultSchema,
  optionValueSchema,
  parentSchema,
  positionSchema,
} from '#blokkli/agent/app/tools/schemas'
import { resolvePosition } from '#blokkli/agent/app/tools/helpers'
import { findCompositionType, writeDenied } from '../../../agent/composition'
import { measureAt, prepareWrite } from '../../../agent/write'
import { issuesAfter } from '../../../agent/checks'
import { placeIn } from '../../../editor/measure'
import { resolveOwnOptions } from '../../../agent/options'
import { paragraphsSchema } from '../../../agent/schemas'

export default defineBlokkliAgentTool({
  name: 'create_composition',
  summary: 'Add a composition, a custom-designed section.',
  description:
    "Add a composition: a bespoke section written as markup (HTML elements and the paragraphs it places) and a <style> block. Call get_composition_guide first. The markup refers to each text as {{ texts.key }}; the texts go in texts, in the page language. The placed paragraphs' values go in paragraphs, by key. The result lists warnings worth fixing. It also lists what the editor's checks flag in the composition as it renders (issues).",
  category: 'mutation',
  modes: ['editing'],
  lazy: true,
  label($t) {
    return $t('aiAgentCreateCompositionRunning', 'Creating composition', {
      more: true,
    })
  },
  paramsSchema: z.object({
    source: z.string().describe('The markup, then the <style> block.'),
    texts: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        'The text of each key the source refers to, in the page language: HTML for a markup text (v-html), plain text for the others',
      ),
    paragraphs: paragraphsSchema,
    options: z
      .record(z.string(), optionValueSchema)
      .optional()
      .describe(
        "The composition paragraph's own options, by key: its frame (get_composition_guide names the option and its values). Without, the defaults.",
      ),
    parent: parentSchema.describe(
      'The parent entity to add the composition to',
    ),
    position: positionSchema,
  }),
  resultSchema: mutationResultSchema,
  requiredAdapterMethods: ['getAuthToken', 'addComposition'],
  async execute(ctx, params) {
    // Before anything is read or compiled for it.
    const denied = writeDenied(ctx.app)
    if (denied) return denied

    const field = ctx.app.fields.find(params.parent.uuid, params.parent.field)
    if (!field) {
      return {
        error: `Field not found: ${params.parent.field} on entity ${params.parent.uuid}`,
      }
    }
    const target = findCompositionType(ctx.app, field.allowedBundles)
    if ('error' in target) return target
    const own = resolveOwnOptions(ctx.app, target, params.options)
    if ('error' in own) return own

    const resolved = resolvePosition(
      ctx.app,
      params.parent.uuid,
      params.parent.field,
      params.position,
    )
    if ('error' in resolved) return resolved

    const write = await prepareWrite(
      ctx,
      target,
      null,
      params.source,
      params.texts ?? {},
      params.paragraphs ?? {},
      measureAt(
        ctx.app,
        placeIn(ctx.app, params.parent),
        target.bundle,
        null,
        own.options,
      ),
    )
    if ('error' in write) return write

    const uuid = crypto.randomUUID()

    return {
      type: 'add' as const,
      label: ctx.app.$t('aiAgentCreateCompositionDone', 'Added composition'),
      result: {
        warnings: write.warnings,
        ...(write.note ? { note: write.note } : {}),
        version: write.version,
      },
      // With `issues`: what the editor's checks flag in it.
      after: issuesAfter(ctx.app, uuid, write),
      // One step: the composition with its options, its output, its source,
      // its texts and the paragraphs it places.
      apply: (adapter) =>
        adapter.addComposition({
          host: {
            type: params.parent.type,
            uuid: params.parent.uuid,
            fieldName: params.parent.field,
          },
          afterUuid: resolved.afterUuid,
          uuid,
          bundle: target.bundle,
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
