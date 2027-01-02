/**
 * A field up to this length is returned whole: the model then has the text
 * it is to change, or to answer from, without reading the paragraph again.
 * In the model test's runs it read the paragraph again before two of four
 * changes of a text that a search had found, each time after loading a tool
 * for that; a translation needs the whole text.
 */
export const WHOLE_FIELD_LENGTH = 1200

/**
 * What the whole fields of one result may have together. A search for a
 * common word then stays about as large as a read of a small page, however
 * large the page is; the matches after that have a snippet.
 */
export const WHOLE_FIELDS_LENGTH = 6000

/** How much of a text a snippet has before and after the first hit. */
const SNIPPET_BEFORE = 50
const SNIPPET_AFTER = 100

/** A text that has the query: a field's stored value, or what the page shows. */
export type FoundText = {
  uuid: string
  bundle: string
  /**
   * `field`: the stored value of a field. `rendered`: the paragraph's own
   * text on the page, which may be in no field.
   */
  source: 'field' | 'rendered'
  fieldName?: string
  value: string
  /** How often the query is in `value`. */
  matchCount: number
}

export type SearchMatch = Omit<FoundText, 'value'> & {
  /** The field's whole stored value. */
  text?: string
  /** A part of the value around the first hit, in place of `text`. */
  snippet?: string
}

/** A part of a text around the first hit, marked where it was cut. */
function snippetOf(text: string, regex: RegExp): string {
  // Without the global flag: the first hit, whatever was matched before.
  const first = text.match(
    new RegExp(regex.source, regex.flags.replace('g', '')),
  )
  if (!first || first.index === undefined) {
    return text.slice(0, SNIPPET_BEFORE + SNIPPET_AFTER)
  }

  const start = Math.max(0, first.index - SNIPPET_BEFORE)
  const end = Math.min(
    text.length,
    first.index + first[0].length + SNIPPET_AFTER,
  )

  let snippet = text.slice(start, end).trim()
  if (start > 0) snippet = '...' + snippet
  if (end < text.length) snippet = snippet + '...'
  return snippet
}

/**
 * What a search returns of the texts it found (`found`: in the page's order,
 * a paragraph's fields together).
 *
 * A match is one field, so that a paragraph whose title and text both have
 * the query shows both. The paragraph with the most hits comes first.
 * `paragraphs` are the paragraphs of all matches, also those beyond the
 * limit.
 */
export function searchMatches(
  found: FoundText[],
  regex: RegExp,
  limit: number,
): { matches: SearchMatch[]; totalMatches: number; paragraphs: string[] } {
  const hits = new Map<string, number>()
  for (const text of found) {
    hits.set(text.uuid, (hits.get(text.uuid) ?? 0) + text.matchCount)
  }

  // The sort keeps the order of what is equal: a paragraph's fields stay
  // together, in their own order.
  const sorted = [...found].sort(
    (a, b) => hits.get(b.uuid)! - hits.get(a.uuid)!,
  )

  let room = WHOLE_FIELDS_LENGTH
  const matches = sorted.slice(0, limit).map(({ value, ...match }) => {
    const whole =
      match.source === 'field' &&
      value.length <= WHOLE_FIELD_LENGTH &&
      value.length <= room
    if (!whole) return { ...match, snippet: snippetOf(value, regex) }
    room -= value.length
    return { ...match, text: value }
  })

  return {
    matches,
    totalMatches: found.length,
    paragraphs: [...new Set(sorted.map((text) => text.uuid))],
  }
}
