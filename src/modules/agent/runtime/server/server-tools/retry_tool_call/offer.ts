/**
 * A refused call is offered a retry when its input is longer than this, in
 * characters of its JSON: a shorter one is written again as quickly as the
 * changes to it.
 */
export const RETRY_MIN_INPUT_CHARS = 2000

/** Whether a refused call's input is long enough to offer a retry. */
export function isWorthRetrying(input: Record<string, unknown>): boolean {
  return JSON.stringify(input).length > RETRY_MIN_INPUT_CHARS
}

/**
 * What the error of a refused call says after its own text: that the call
 * can be made again with `retry_tool_call`, and by which handle.
 *
 * The words are the ones the model was checked with (the plan
 * `plans/agent-context`, check 2): change them only with a new check.
 */
export function retryHint(handle: string): string {
  return `\nTo fix this without sending the whole call again: retry_tool_call with call "${handle}" and only what changes.`
}
