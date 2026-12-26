import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import type { MutatedField } from '#blokkli/editor/types/state'
import { readBlockContentFields } from '../helpers'

export const paramsSchema = z.object({})

type PageParagraph = {
  uuid: string
  bundle: string
  text?: string
  referenceFields?: string[]
  children?: Record<string, PageParagraph[]>
}

const paragraphSchema: z.ZodType<PageParagraph> = z.object({
  uuid: z.string().describe('The paragraph UUID'),
  bundle: z.string().describe('The paragraph type'),
  text: z
    .string()
    .optional()
    .describe(
      "The text of the paragraph's own editable fields, concatenated. Left out when it has none.",
    ),
  referenceFields: z
    .array(z.string())
    .optional()
    .describe(
      'Names of reference/link content fields on this paragraph (e.g., media fields)',
    ),
  children: z
    .record(z.string(), z.array(z.lazy(() => paragraphSchema)))
    .optional()
    .describe(
      'The paragraphs inside this one, by the name of the paragraph field they are in',
    ),
})

export const resultSchema = z.object({
  content: z
    .record(z.string(), z.array(paragraphSchema))
    .describe(
      "Every paragraph of the page, by the name of the page's paragraph field it is in, nested as on the page",
    ),
})

export default defineBlokkliAgentTool({
  name: 'get_all_page_content',
  summary:
    'Every paragraph with its UUID and its own text: to find the paragraphs to change.',
  description:
    'Get every paragraph of the page with its uuid, its bundle and the ' +
    'concatenated text of its own editable fields. They come by the ' +
    'paragraph field they are in, in its order, and a paragraph inside ' +
    "another one (an image in a gallery) is in that one's `children`. It " +
    'does not follow references: a teaser has its own text only, not the ' +
    "linked page's. For finding the paragraphs to act on (translate, " +
    'rewrite, delete) by their uuids. For what the page says, ' +
    '`get_page_text` has the rendered page, with the referenced content.',
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentGetAllPageContentRunning', 'Getting all page content', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  execute(ctx) {
    const { blocks, state, $t } = ctx.app
    let count = 0

    // The paragraph fields of each entity: the page's, and each container's.
    const fieldsOf = new Map<string, MutatedField[]>()
    for (const field of state.mutatedFields.value) {
      const fields = fieldsOf.get(field.entityUuid)
      if (fields) {
        fields.push(field)
      } else {
        fieldsOf.set(field.entityUuid, [field])
      }
    }

    /** An entity's paragraphs by field, without the fields that have none. */
    function paragraphsOf(
      entityUuid: string,
    ): Record<string, PageParagraph[]> | undefined {
      const byField: Record<string, PageParagraph[]> = {}
      for (const field of fieldsOf.get(entityUuid) ?? []) {
        const paragraphs: PageParagraph[] = []
        for (const item of field.list) {
          const paragraph = readParagraph(item.uuid)
          if (paragraph) paragraphs.push(paragraph)
        }
        if (paragraphs.length) byField[field.name] = paragraphs
      }
      return Object.keys(byField).length ? byField : undefined
    }

    // Every paragraph is listed, also one without a text or a reference: a
    // container that was left out had its paragraphs look like the page's.
    function readParagraph(uuid: string): PageParagraph | undefined {
      const block = blocks.getBlock(uuid)
      if (!block) return undefined
      count++

      const paragraph: PageParagraph = { uuid, bundle: block.bundle }

      const text = readBlockContentFields(
        ctx.app,
        uuid,
        ctx.itemEntityType,
        block.bundle,
      )
        .map((field) => field.value.trim())
        .filter(Boolean)
        .join('\n\n')
      if (text) paragraph.text = text

      const referenceFields = ctx.app.types.droppableFieldConfig
        .forEntityTypeAndBundle(ctx.itemEntityType, block.bundle)
        .map((field) => field.name)
      if (referenceFields.length) paragraph.referenceFields = referenceFields

      const children = paragraphsOf(uuid)
      if (children) paragraph.children = children

      return paragraph
    }

    const content = paragraphsOf(ctx.app.context.value.entityUuid) ?? {}

    return {
      label:
        count === 1
          ? $t('aiAgentGetAllPageContentDoneOne', 'Got content from 1 block')
          : $t(
              'aiAgentGetAllPageContentDone',
              'Got content from @count blocks',
            ).replace('@count', String(count)),
      result: {
        content,
      },
    }
  },
})
