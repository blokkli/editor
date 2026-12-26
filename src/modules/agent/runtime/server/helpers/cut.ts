import type {
  GenericContentBlock,
  GenericMessage,
  GenericNoteBlock,
  UsageTurn,
} from '../../shared/types'
import { PLAN_RULES } from './plan'
import type { ServerPlan } from './plan'

/**
 * The cut: a conversation that is over its context ceiling starts again from
 * a summary of itself.
 *
 * Nothing of a request is shortened or dropped along the way, so a
 * conversation only grows. When its last request took more of the model's
 * context than the ceiling, the server asks the model once for a summary
 * (the same request with one more message, so it reads the cache), and the
 * log begins again with it. It's rare, and one step: every cut loses what the
 * summary leaves out.
 */

/**
 * What a request took of the model's context: its whole input, read from the
 * cache or not. What the provider counted, not an estimate.
 */
export function contextTokensOf(usage: Omit<UsageTurn, 'pricing'>): number {
  return (
    usage.inputTokens +
    usage.cacheCreationInputTokens +
    usage.cacheReadInputTokens
  )
}

/**
 * Asks the model for the summary. Text of the server in the user's place,
 * sent once and never recorded.
 */
export const SUMMARY_REQUEST = `[This conversation has grown long. Its messages are now replaced by a summary, and you go on from that summary alone: nothing else of the conversation so far will be there, neither the user's messages nor the results of your tool calls. Write that summary now, as plain text, and call no tools.

Write down what you need to go on as if nothing were missing:

1. What the user asked for: each request in this conversation, in their words where the wording matters, and what became of it.
2. What you changed on the page: the paragraphs you added, changed, moved or deleted, with their types and UUIDs.
3. What you learned and still need: the page's structure as far as it matters, UUIDs, what the user prefers and what they corrected, what was decided.
4. What is open: the work you are in the middle of, and its next step.

The results of your tool calls will be gone too: what you read of the page, and any guide. Write down the facts from them that you still need, not that you read them: what you need whole after the summary (a guide, a paragraph's text or source), you will have to read again. So will the images the user sent, and you can't look at them again: write down what they show that you still need.

Leave out what is no longer needed. Don't address the user: they don't see this text.]`

/**
 * Sends the model on after a cut in the middle of its work, when no plan
 * names a step to go on with.
 */
export const CONTINUE_AFTER_CUT =
  "[Go on with the work on the user's last message, from where the summary ends.]"

/**
 * The messages of the request for a summary: the conversation as it is, and
 * the request at its end. The conversation's own messages aren't touched.
 */
export function withSummaryRequest(
  messages: GenericMessage[],
): GenericMessage[] {
  const ask: GenericContentBlock = { type: 'text', text: SUMMARY_REQUEST }
  const last = messages.at(-1)
  if (last?.role !== 'user') {
    return [...messages, { role: 'user', content: [ask] }]
  }
  const content: GenericContentBlock[] =
    typeof last.content === 'string'
      ? [{ type: 'text', text: last.content }]
      : last.content
  return [
    ...messages.slice(0, -1),
    { role: 'user', content: [...content, ask] },
  ]
}

const STEP_STATUS = {
  completed: 'done',
  in_progress: 'the current step',
  pending: 'open',
} as const

/**
 * A running plan, how far it is and how it goes on, or null when no step of
 * it is open. The model read all of it from the results of the plan's tools,
 * which a cut removes.
 */
export function planProgress(plan: ServerPlan): string | null {
  if (plan.steps.every((step) => step.status === 'completed')) return null
  return [
    `The plan "${plan.title}" is running. Its steps:`,
    ...plan.steps.map((step, i) => {
      const line = `${i + 1}. ${step.label} (${STEP_STATUS[step.status]})`
      return step.status === 'completed' ? line : `${line}: ${step.description}`
    }),
    `Go on with it: ${PLAN_RULES}`,
  ].join('\n')
}

/**
 * Stands before the user's message that the model was working on when the
 * cut came. The message itself follows, in an entry of its own.
 */
export const OPEN_MESSAGE =
  "[The user's last message, which you were working on:]"

/**
 * The message a conversation begins with after a cut.
 *
 * - The summary, as the model wrote it. Text in the user's place and not a
 *   note: it holds text from tool results, which must not get the standing
 *   of a system message.
 * - A running plan: as it is, not as the summary retells it.
 * - The editor's state in full, and the user's language: what the model was
 *   told of them is gone.
 * - With `open`, the line that names what comes next: the user's message
 *   the model was working on when the cut came in the middle of a turn. The
 *   log keeps that message as an entry of its own (`ConversationLog.cut`),
 *   so it's none of these blocks. Last, since nothing may stand between the
 *   line and the message.
 */
export function cutBlocks(input: {
  summary: string
  plan: ServerPlan | null
  /** The user's message the model is working on follows these blocks. */
  open: boolean
  /**
   * The editor's state, in the form of a conversation's first message, and
   * the user's language.
   */
  stateNotes: GenericNoteBlock[]
}): GenericContentBlock[] {
  const progress = input.plan ? planProgress(input.plan) : null
  return [
    {
      type: 'text',
      text: `[This conversation grew too long to go on as it was. Its messages up to here were replaced by the summary below, which you wrote. The results of your tool calls are gone with them: what you had read of the page, and any guide. Read again what you need before you rely on it or write to it.]\n\n${input.summary.trim()}`,
    },
    ...(progress ? [{ type: 'text' as const, text: `[${progress}]` }] : []),
    ...input.stateNotes,
    ...(input.open ? [{ type: 'text' as const, text: OPEN_MESSAGE }] : []),
  ]
}
