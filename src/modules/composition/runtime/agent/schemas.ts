import { z } from 'zod'
import { contentFieldValueSchema } from '#blokkli/agent/app/tools/schemas'

/**
 * The values of the paragraphs a composition places, by key: the shape of
 * add_paragraphs' `contentFields`.
 */
export const paragraphsSchema = z
  .record(
    z.string(),
    z.object({
      contentFields: z.record(z.string(), contentFieldValueSchema),
    }),
  )
  .optional()
  .describe(
    "The values of the paragraphs the source places, by their key, as add_paragraphs takes them. get_composition_guide names each type's fields. A new paragraph needs all of them; a field left out keeps its value.",
  )
