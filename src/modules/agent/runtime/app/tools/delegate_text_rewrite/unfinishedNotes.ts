/** A field of the rewrite's request, as the tool's results name one. */
type FieldReference = { uuid: string; fieldName: string }

/**
 * What the model is told when the rewrite's response reached its output
 * limit: which fields have no new text, and what to do about them. Without
 * it the model takes the rewrite for complete.
 *
 * `requested` is how many fields the request asked for whose response was
 * cut off. A field that was asked for alone doesn't fit in one response,
 * and the model isn't sent back to make the same call.
 */
export function cutOffFieldsMessage(
  fields: FieldReference[],
  requested: number,
): string | undefined {
  if (!fields.length) return undefined
  const list = fields.map((f) => `"${f.uuid}" ${f.fieldName}`).join(', ')
  const what = `The rewrite's response reached its output limit before it was complete. ${fields.length} field(s) have no new text and are unchanged: ${list}.`
  if (requested === 1) {
    return `${what} It was the only field of the request: its new text doesn't fit in one response, and the same call would end the same way. Tell the user, or change the text in parts with another tool.`
  }
  return `${what} Call delegate_text_rewrite again for them, with fewer fields per call.`
}

/**
 * What the model is told when the rewrite's request failed after its
 * response had begun: which fields have no new text, and why. `failure` is
 * the error's message.
 */
export function failedFieldsMessage(
  fields: FieldReference[],
  failure: string,
): string | undefined {
  if (!fields.length) return undefined
  const list = fields.map((f) => `"${f.uuid}" ${f.fieldName}`).join(', ')
  return `The rewrite's request failed before its response was complete (${failure}). ${fields.length} field(s) have no new text and are unchanged: ${list}. Call delegate_text_rewrite again for them.`
}
