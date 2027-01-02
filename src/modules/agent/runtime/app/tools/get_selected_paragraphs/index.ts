import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'

export const paramsSchema = z.object({})

const paragraphSchema = z.object({
  uuid: z.string().describe('The paragraph UUID'),
  bundle: z.string().describe('The paragraph type'),
  label: z.string().describe('Human-readable paragraph label'),
})

export const resultSchema = z.object({
  paragraphs: z
    .array(paragraphSchema)
    .describe('Currently selected paragraphs'),
})

export default defineBlokkliAgentTool({
  name: 'get_selected_paragraphs',
  summary: 'The paragraphs that are selected right now.',
  description:
    'Get the paragraphs currently selected by the user. Returns an empty array if nothing is selected.',
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentGetSelectedBlocksRunning', 'Getting selected blocks', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  execute(ctx) {
    const { selection, types, $t } = ctx.app

    const paragraphs = selection.items.value.map((item) => {
      const bundle = item?.bundle ?? 'unknown'
      return {
        uuid: item.uuid,
        bundle,
        label: types.getBlockLabel(bundle),
      }
    })

    const count = paragraphs.length
    const label =
      count === 0
        ? $t('aiAgentGetSelectedBlocksNone', 'No blocks selected')
        : count === 1
          ? $t('aiAgentGetSelectedBlocksDoneOne', '1 block selected')
          : $t(
              'aiAgentGetSelectedBlocksDone',
              '@count blocks selected',
            ).replace('@count', String(count))

    return {
      label,
      result: { paragraphs },
      affectedUuids: paragraphs.map((b) => b.uuid),
    }
  },
})
