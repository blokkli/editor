import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import {
  mutationResultSchema,
  optionValueSchema,
} from '#blokkli/agent/app/tools/schemas'
import { findComposition, writeDenied } from '../../../agent/composition'
import { storedVersion } from '../../../agent/source'
import { measureAt, prepareWrite } from '../../../agent/write'
import { findingsBefore, issuesAfter } from '../../../agent/checks'
import { placeOf } from '../../../editor/measure'
import { resolveOwnOptions } from '../../../agent/options'
import { paragraphsSchema } from '../../../agent/schemas'

export default defineBlokkliAgentTool({
  name: 'update_composition',
  summary: "Replace a composition's whole source.",
  description:
    "Replace the whole source of a composition paragraph. For changes to parts of it, use edit_composition instead. Give the version of the source this replaces (get_composition and every write return it): a source that changed since is not replaced. Keep the key of each paragraph you keep: a paragraph whose key changes is replaced by a new one. A text the source no longer refers to is deleted, in every language. The result lists warnings worth fixing and what the editor's checks flag in the composition since this change (issues), and has the new version.",
  category: 'mutation',
  modes: ['editing'],
  lazy: true,
  label($t) {
    return $t('aiAgentUpdateCompositionRunning', 'Updating composition', {
      more: true,
    })
  },
  paramsSchema: z.object({
    uuid: z.string().describe('UUID of the composition paragraph'),
    version: z
      .string()
      .optional()
      .describe(
        "The version of the source this replaces: as get_composition or the last write returned it. Refused when it isn't the current one",
      ),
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
    // Before anything is read or compiled for it.
    const denied = writeDenied(ctx.app)
    if (denied) return denied

    const target = findComposition(ctx.app, params.uuid)
    if ('error' in target) return target
    const own = resolveOwnOptions(ctx.app, target, params.options)
    if ('error' in own) return own

    // A whole source written from another version would undo what changed
    // since: an edit of this conversation, an undo, a write from elsewhere.
    const current = storedVersion(ctx.app, params.uuid, target)
    if (current && !params.version) {
      return {
        error:
          'Nothing was changed: give the version of the source this replaces, as get_composition returns it.',
      }
    }
    if (current && params.version !== current) {
      return {
        error: `Nothing was changed: the source is no longer the version ${params.version} (it was changed since, or a change was undone). Call get_composition, and write from what it returns.`,
      }
    }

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

    // What the checks flag now is not this change's.
    const known = await findingsBefore(ctx.app, params.uuid)

    return {
      type: 'options' as const,
      label: ctx.app.$t('aiAgentUpdateCompositionDone', 'Updated composition'),
      result: {
        warnings: write.warnings,
        ...(write.note ? { note: write.note } : {}),
        version: write.version,
      },
      affectedUuids: [params.uuid],
      // With `issues`: what the editor's checks flag since.
      after: issuesAfter(ctx.app, params.uuid, write, known),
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
