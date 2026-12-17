import { z } from 'zod'
import { contentFieldValueSchema } from '#blokkli/agent/app/tools/schemas'

/**
 * The values of the paragraphs a composition places, by key: the shape of
 * add_paragraphs' `contentFields`. The model gets only the description of a
 * record (its value schema doesn't reach it), so the description has the shape.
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
    'The values of the paragraphs the source places, by their key: { "<key>": { "contentFields": { "<field name>": <value> } } }, as add_paragraphs takes them. A media item or another entity is { "entityType": "media", "entityId": "405" }, a link its URI ("entity:node/12"), a label plain words. get_composition_guide names the fields of each type. A new paragraph needs all of them; a field left out keeps its value.',
  )
