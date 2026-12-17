import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { mutationResultSchema } from '#blokkli/agent/app/tools/schemas'
import {
  canWriteCompositions,
  findComposition,
} from '../../../agent/composition'
import { readSource } from '../../../agent/source'
import { measureAt, prepareWrite } from '../../../agent/write'
import { placeOf } from '../../../editor/measure'

function countOccurrences(haystack: string, needle: string): number {
  let count = 0
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    count++
    index = haystack.indexOf(needle, index + needle.length)
  }
  return count
}

export default defineBlokkliAgentTool({
  name: 'edit_composition',
  description:
    'Change part of a composition: replaces old_string in its source (as get_composition returns it) with new_string. old_string must match the source exactly (whitespace included) and occur exactly once, unless replace_all is set. A text new_string refers to for the first time goes in texts. Call get_composition first. The result lists warnings worth fixing.',
  category: 'mutation',
  prunedSummary: (r) => (r.success ? 'edited composition' : 'rejected'),
  modes: ['editing'],
  lazy: true,
  isAvailable: canWriteCompositions,
  label($t) {
    return $t('aiAgentEditCompositionRunning', 'Editing composition', {
      more: true,
    })
  },
  paramsSchema: z.object({
    uuid: z.string().describe('UUID of the composition paragraph'),
    old_string: z
      .string()
      .describe('The text to replace, exactly as in the source'),
    new_string: z.string().describe('The text to put in its place'),
    replace_all: z
      .boolean()
      .optional()
      .describe('Replace every occurrence instead of exactly one'),
    texts: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        'Texts to write, by key, in the page language: every key new_string adds, those to change, and those that change between plain and markup. HTML for a markup text (v-html). The others keep their text',
      ),
  }),
  resultSchema: mutationResultSchema,
  requiredAdapterMethods: [
    'getAuthToken',
    'updateComposition',
    'getCompositionSource',
  ],
  async execute(ctx, params) {
    const target = findComposition(ctx.app, params.uuid)
    if ('error' in target) return target
    if (!params.old_string) return { error: 'old_string is empty.' }

    const read = await readSource(ctx.app, params.uuid, target)
    if ('error' in read) return read
    const count = countOccurrences(read.source, params.old_string)
    if (count === 0) {
      return {
        error:
          'old_string was not found in the source. Call get_composition and copy the text exactly, whitespace included.',
      }
    }
    if (count > 1 && !params.replace_all) {
      return {
        error: `old_string occurs ${count} times. Add more of the surrounding text so that it occurs once, or set replace_all.`,
      }
    }
    const source = params.replace_all
      ? read.source.split(params.old_string).join(params.new_string)
      : read.source.replace(params.old_string, () => params.new_string)

    const write = await prepareWrite(
      ctx,
      target,
      params.uuid,
      source,
      params.texts ?? {},
      measureAt(
        ctx.app,
        placeOf(ctx.app, params.uuid),
        target.bundle,
        params.uuid,
      ),
    )
    if ('error' in write) return write

    return {
      type: 'options' as const,
      label: ctx.app.$t('aiAgentEditCompositionDone', 'Edited composition'),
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
        }),
    }
  },
})
