import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { mutationResultSchema } from '#blokkli/agent/app/tools/schemas'
import { findComposition, writeDenied } from '../../../agent/composition'
import { readSource } from '../../../agent/source'
import { measureAt, prepareWrite } from '../../../agent/write'
import { findingsBefore, issuesAfter } from '../../../agent/checks'
import { placeOf } from '../../../editor/measure'
import { paragraphsSchema } from '../../../agent/schemas'
import { applyEdits, describeFailures } from '#blokkli/agent/shared/textEdits'
import { changedParts, EDIT_HINTS } from '../../../agent/edits'

export default defineBlokkliAgentTool({
  name: 'edit_composition',
  summary:
    'Change parts of a composition: its source, its texts, the paragraphs it places.',
  description:
    "Change parts of a composition: each edit replaces old_string in its source (as get_composition returns it) with new_string. Give every change in one call: the edits apply in order, each to the source as the edits before it left it, and are saved together or not at all. An old_string must match the source exactly (whitespace included) and occur exactly once, unless its edit sets replace_all. A text an edit refers to for the first time goes in texts, a paragraph it places for the first time in paragraphs. To change only texts or the placed paragraphs' values, leave out edits. Call get_composition first. The result lists warnings worth fixing and what the editor's checks flag in the composition since this change (issues), and shows the changed parts of the new source (changed: each with the number of its first line, and the lines around the change): write the next edit from those and from what you read, without reading again.",
  category: 'mutation',
  modes: ['editing'],
  lazy: true,
  label($t) {
    return $t('aiAgentEditCompositionRunning', 'Editing composition', {
      more: true,
    })
  },
  paramsSchema: z.object({
    uuid: z.string().describe('UUID of the composition paragraph'),
    edits: z
      .array(
        z.object({
          old_string: z
            .string()
            .describe('The text to replace, exactly as in the source'),
          new_string: z.string().describe('The text to put in its place'),
          replace_all: z
            .boolean()
            .optional()
            .describe('Replace every occurrence instead of exactly one'),
        }),
      )
      .optional()
      .describe('The changes to the source, in the order they apply'),
    texts: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        'Texts to write, by key, in the page language: every key an edit adds, those to change, and those that change between plain and markup. HTML for a markup text (v-html). The others keep their text',
      ),
    paragraphs: paragraphsSchema,
  }),
  resultSchema: mutationResultSchema,
  requiredAdapterMethods: [
    'getAuthToken',
    'updateComposition',
    'getCompositionSource',
  ],
  async execute(ctx, params) {
    // Before anything is read or compiled for it.
    const denied = writeDenied(ctx.app)
    if (denied) return denied

    const target = findComposition(ctx.app, params.uuid)
    if ('error' in target) return target
    const edits = params.edits ?? []
    if (!edits.length && !params.texts && !params.paragraphs) {
      return {
        error: 'Nothing to change: give edits, texts or paragraphs.',
      }
    }

    const read = await readSource(ctx.app, params.uuid, target)
    if ('error' in read) return read
    // All of them or none: one compile, one mutation, one step to undo.
    const applied = applyEdits(read.source, edits)
    if ('failures' in applied) {
      return {
        error: describeFailures(applied.failures, edits.length, EDIT_HINTS),
      }
    }

    const write = await prepareWrite(
      ctx,
      target,
      params.uuid,
      applied.text,
      params.texts ?? {},
      params.paragraphs ?? {},
      measureAt(
        ctx.app,
        placeOf(ctx.app, params.uuid),
        target.bundle,
        params.uuid,
      ),
    )
    if ('error' in write) return write

    // What the checks flag now is not this change's.
    const known = await findingsBefore(ctx.app, params.uuid)

    return {
      type: 'options' as const,
      label: ctx.app.$t('aiAgentEditCompositionDone', 'Edited composition'),
      result: {
        warnings: write.warnings,
        ...(write.note ? { note: write.note } : {}),
        version: write.version,
        // What the edits made of the source: the model goes on from its read
        // and these, without reading again.
        ...(applied.ranges.length
          ? changedParts(write.source, applied.ranges)
          : {}),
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
        }),
    }
  },
})
