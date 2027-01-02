import type { GenericNoteBlock, TurnEnd } from '../../shared/types'

/**
 * What the server tells the model about a response that ended early. Each is
 * a fact, recorded where it was observed.
 */

/** The user stopped the response. */
export const STOPPED_NOTE = 'The user stopped your response at this point.'

/** A request failed after the response had begun. */
export const FAILED_NOTE =
  'Your response ended at this point with an error, before it was complete.'

/**
 * The response reached its output limit: in the input of a call to `tool`,
 * or in its text.
 */
export function cutOffNote(maxTokens: number, tool: string | null): string {
  if (!tool) {
    return `Your response reached its limit of ${maxTokens} output tokens and ends where the limit cut it off.`
  }
  return `Your response reached its limit of ${maxTokens} output tokens while you wrote the input of a "${tool}" call, so that call wasn't made. The same call would end the same way: a shorter input fits, or several smaller calls (a small part first, then additions to it).`
}

/**
 * The server ended the turn after that many responses in a row which reached
 * the output limit inside a tool call (`calls_cut_off`), or which had no tool
 * call that succeeded (`calls_failed`).
 */
export function turnEndedNote(
  reason: Extract<TurnEnd, 'calls_cut_off' | 'calls_failed'>,
  responses: number,
): string {
  const what =
    reason === 'calls_cut_off'
      ? 'reached the output limit inside a tool call'
      : 'had no tool call that succeeded'
  return `The turn was ended at this point: ${responses} responses in a row ${what}.`
}

/**
 * A note as text in a user message, for a model that takes no other place
 * for it: in brackets, so that it doesn't read as the user's words.
 */
export function noteAsText(note: GenericNoteBlock): string {
  return `[${note.text}]`
}
