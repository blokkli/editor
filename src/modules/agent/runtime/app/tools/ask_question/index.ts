import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { booleanParamWithDefault } from '../../../shared/toolParams'
import Component from './Component.vue'
import { optionsError } from './answer'

const optionSchema = z.object({
  label: z
    .string()
    .describe(
      'The option as the user picks it, and the answer you get: a few words, or the wording itself when the options are wordings',
    ),
  description: z
    .string()
    .optional()
    .describe(
      'What the option means or what happens with it, in a sentence. Shown below the label.',
    ),
})

export const paramsSchema = z.object({
  question: z.string().describe('The question to ask the user'),
  options: z
    .array(optionSchema)
    .describe('The options to choose from, each with a label of its own'),
  multiSelect: booleanParamWithDefault(
    `Allow selecting multiple options. If false, the user has the option to enter a custom option if none of the options are good.`,
    false,
  ),
  paragraphUuids: z
    .array(z.string())
    .optional()
    .describe(
      'Optional UUIDs of paragraphs this question relates to. When provided, these paragraphs will be highlighted on the page.',
    ),
})

export const resultSchema = z.object({
  selected: z
    .union([z.string(), z.array(z.string())])
    .nullable()
    .describe(
      'The label of the picked option, or the labels where several can be picked. Null when the user typed an answer or cancelled.',
    ),
  ownAnswer: z
    .string()
    .optional()
    .describe('What the user typed in place of an option'),
  label: z
    .string()
    .optional()
    .describe('Human-readable label of what was selected (for UI display)'),
})

export type AskQuestionParams = z.infer<typeof paramsSchema>
export type AskQuestionResult = z.infer<typeof resultSchema>

export default defineBlokkliAgentTool({
  name: 'ask_question',
  description:
    'Ask the user a question with options to pick from. Say what an option means in its description, not in a text before the call.',
  category: 'query',
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentAskQuestionRunning', 'Waiting for answer', { more: true })
  },
  paramsSchema,
  resultSchema,
  component: Component,
  execute(_ctx, params) {
    const error = optionsError(params.options)
    return error ? { error } : params
  },
})
