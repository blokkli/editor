import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import Component from './Component.vue'

const mediaItemSchema = z.object({
  mediaId: z.string().describe('The unique ID of the media item'),
  label: z.string().describe('The display label/title of the media'),
  mediaBundle: z.string().describe('The media type (e.g., "image", "video")'),
  thumbnail: z.string().optional().describe('URL of the thumbnail image'),
})

export const paramsSchema = z.object({
  items: z
    .array(mediaItemSchema)
    .describe('Media items from search_media to display for selection'),
  prompt: z
    .string()
    .optional()
    .describe('Optional message to show the user explaining what to select'),
})

export const resultSchema = z.object({
  selected: mediaItemSchema
    .nullable()
    .describe('The selected media item, or null if the user cancelled'),
  label: z
    .string()
    .optional()
    .describe('Human-readable label of the prompt (for UI display)'),
})

export type SelectMediaParams = z.infer<typeof paramsSchema>
export type SelectMediaResult = z.infer<typeof resultSchema>
export type SelectMediaItem = z.infer<typeof mediaItemSchema>

export default defineBlokkliAgentTool({
  name: 'select_media',
  summary: 'Let the user pick one of several media.',
  description:
    'Show a thumbnail grid of media items for the user to select from. Use this when search_media returns multiple results and you want the user to choose one.',
  category: 'query',
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentSelectMediaRunning', 'Selecting media', { more: true })
  },
  lazy: true,
  paramsSchema,
  resultSchema,
  component: Component,
  execute(_ctx, params) {
    return params
  },
})
