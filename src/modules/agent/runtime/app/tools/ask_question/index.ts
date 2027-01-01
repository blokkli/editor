import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { booleanParamWithDefault } from '../../../shared/toolParams'
import Component from './Component.vue'
import { questionsError } from './answer'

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

const questionSchema = z.object({
  header: z
    .string()
    .min(1)
    .describe(
      'Two or three words that name what the question is about. The title above the question, and what stands for it in the conversation once it is answered.',
    ),
  question: z
    .string()
    .describe(
      'The question to ask the user, and before it what they have to know to answer: what you found, or why you ask. Shown as text below the header.',
    ),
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

export const paramsSchema = z.object({
  questions: z
    .array(questionSchema)
    .min(1)
    .max(4)
    .describe(
      'One question per decision, 1 to 4. Ask decisions that do not depend on each other in the same call: the user answers them one after the other and confirms once.',
    ),
})

const answerSchema = z.object({
  header: z.string().describe('The header of the question it answers'),
  selected: z
    .union([z.string(), z.array(z.string())])
    .nullable()
    .describe(
      'The label of the picked option, or the labels where several can be picked. Null when the user typed an answer.',
    ),
  ownAnswer: z
    .string()
    .optional()
    .describe('What the user typed in place of an option'),
})

export const resultSchema = z.object({
  answers: z
    .array(answerSchema)
    .nullable()
    .describe(
      'An answer per question, in the order of the questions. Null when the user cancelled.',
    ),
  label: z
    .string()
    .optional()
    .describe(
      'Human-readable label of what was selected (for UI display): a line per question',
    ),
})

export type AskQuestionParams = z.infer<typeof paramsSchema>
export type AskQuestionResult = z.infer<typeof resultSchema>

export default defineBlokkliAgentTool({
  name: 'ask_question',
  description:
    'Ask the user a question with options to pick from, or several questions at once. Say what an option means in its description, not in a text before the call.',
  category: 'query',
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentAskQuestionRunning', 'Waiting for answer', { more: true })
  },
  paramsSchema,
  resultSchema,
  component: Component,
  execute(_ctx, params) {
    const error = questionsError(params.questions)
    return error ? { error } : params
  },
})
