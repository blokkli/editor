/**
 * The provider's safeguards can decline a request: a response that succeeded
 * (no error, no retry catches it) and ends with the stop reason `refusal`,
 * before any output or partway through it. Nothing of such a response is
 * used. Every place that asks the model has to tell one from a finished
 * response: the conversation's loop, its summary, a rewrite's stream and the
 * routing.
 */

/** What the user reads of a rewrite's request that was declined. */
export const REFUSED_MESSAGE = "The model's provider declined the request."

/**
 * Refusals are counted apart from errors, which don't include them: one
 * line per declined request, with the model, the policy area the provider
 * named (if any) and which of the agent's requests it was.
 */
export function logRefusal(
  request: 'turn' | 'summary' | 'rewrite' | 'routing',
  model: string,
  category: string | null | undefined,
): void {
  console.warn(
    `[blokkli agent] The provider declined a request (${request}, model ${model}, category ${category ?? 'none'}).`,
  )
}
