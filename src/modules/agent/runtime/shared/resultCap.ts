/**
 * A recorded tool result is at most this many characters long, about 25,000
 * tokens. A backstop: the tools bound their own results well below it.
 */
export const MAX_RESULT_CHARS = 100_000

/**
 * Caps a tool result's content. Once, when the result is recorded: from then
 * on every request sends it as it is.
 *
 * The note says how much is missing, so that the model doesn't take the cut
 * for the end. It counts into the cap: a capped result fits, and isn't cut
 * again when it is read back from a stored conversation.
 */
export function capResult(content: string, max = MAX_RESULT_CHARS): string {
  if (content.length <= max) return content
  const note = (missing: number) =>
    `\n[The result was cut off here: ${missing} of its ${content.length} characters are missing. If you need them, call the tool again for a smaller part.]`
  let end = Math.max(0, max - note(content.length).length)
  // Not between the two halves of a character outside the basic plane.
  const last = content.charCodeAt(end - 1)
  if (last >= 0xd800 && last <= 0xdbff) end--
  return content.slice(0, end) + note(content.length - end)
}
