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

/**
 * What the model is told when the provider's safeguards declined the
 * rewrite's request: which fields have no new text. The same request would
 * be declined again, so the model isn't sent back with it.
 */
export function refusedFieldsMessage(
  fields: FieldReference[],
): string | undefined {
  if (!fields.length) return undefined
  const list = fields.map((f) => `"${f.uuid}" ${f.fieldName}`).join(', ')
  return `The provider of the rewrite's model declined its request: its safeguards stopped it. ${fields.length} field(s) have no new text and are unchanged: ${list}. The same request would be declined again, so don't call delegate_text_rewrite again for them: write their new text with another tool, or tell the user.`
}

/**
 * What the model is told when a complete response had text that became no
 * edit of a field of the request (no marker, a field without its mode, a
 * field that wasn't asked for): the fields that got no edit. One of them may
 * be a field that the response left out since it needs no change, which
 * can't be told from one whose edit was lost.
 */
export function unreadFieldsMessage(
  fields: FieldReference[],
): string | undefined {
  if (!fields.length) return undefined
  const list = fields.map((f) => `"${f.uuid}" ${f.fieldName}`).join(', ')
  return `A part of the rewrite's response was not an edit of a field of the request, and was dropped. ${fields.length} field(s) of the request got no edit and are unchanged: ${list}. Call delegate_text_rewrite again for those that need the change, or write their new text with another tool.`
}

/**
 * What the model is told when none of a field's edits found the text it
 * searches for: the field is as it was, though a change was meant.
 */
export function unmatchedFieldsMessage(
  fields: FieldReference[],
): string | undefined {
  if (!fields.length) return undefined
  const list = fields.map((f) => `"${f.uuid}" ${f.fieldName}`).join(', ')
  return `The rewrite's edits of ${fields.length} field(s) found nothing to replace: what they search for is not in the field's text. They are unchanged: ${list}. Call delegate_text_rewrite again for them, or write their new text with another tool.`
}

/**
 * What the model is told when some of a field's edits found nothing to
 * replace: its new text has the others only. `edits` is how many the field
 * had.
 */
export function partlyUnmatchedMessage(
  fields: Array<FieldReference & { unmatched: number; edits: number }>,
): string | undefined {
  if (!fields.length) return undefined
  const list = fields
    .map(
      (f) => `"${f.uuid}" ${f.fieldName} (${f.unmatched} of ${f.edits} edits)`,
    )
    .join(', ')
  return `Some of the rewrite's edits found nothing to replace and are not part of the new text: ${list}.`
}

/**
 * What the model is told when the writer left fields of the request as they
 * are, beside those that the user decided on: how many. The result names the
 * fields that changed, and the model otherwise reads the page again to see
 * what became of the others. In a translation that is made from the source
 * language, those are the fields whose translation the writer kept.
 */
export function unchangedFieldsMessage(
  count: number,
  keptTranslations: boolean,
): string | undefined {
  if (!count) return undefined
  return keptTranslations
    ? `${count} other field(s) of the request keep the translation they have: the writer found that it still says what the text in the source language says.`
    : `${count} other field(s) of the request are as they were: the writer changed nothing in them.`
}
