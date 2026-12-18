/** One replacement in a composition's source. */
export type CompositionEdit = {
  old_string: string
  new_string: string
  replace_all?: boolean
}

/** Why an edit doesn't apply. `index` is its place in the list, from 0. */
export type EditFailure =
  | { index: number; kind: 'empty' | 'same' | 'missing' }
  | { index: number; kind: 'ambiguous'; count: number }

function countOccurrences(haystack: string, needle: string): number {
  let count = 0
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    count++
    index = haystack.indexOf(needle, index + needle.length)
  }
  return count
}

/**
 * Applies edits to a composition's source, in order: each to the source as the
 * edits before it left it. An `old_string` must occur exactly once in it,
 * unless its edit has `replace_all`; `new_string` is taken literally.
 *
 * All or nothing: when an edit doesn't apply, the result is every edit that
 * doesn't, and no source. The edits after a failed one are still tried, on the
 * source without it, so that one call names all there is to fix. An edit that
 * builds on a failed one is then named too.
 */
export function applyEdits(
  source: string,
  edits: CompositionEdit[],
): { source: string } | { failures: EditFailure[] } {
  const failures: EditFailure[] = []
  let current = source
  edits.forEach((edit, index) => {
    const { old_string: oldString, new_string: newString } = edit
    if (oldString === '') {
      failures.push({ index, kind: 'empty' })
      return
    }
    if (oldString === newString) {
      failures.push({ index, kind: 'same' })
      return
    }
    const count = countOccurrences(current, oldString)
    if (count === 0) {
      failures.push({ index, kind: 'missing' })
      return
    }
    if (count > 1 && !edit.replace_all) {
      failures.push({ index, kind: 'ambiguous', count })
      return
    }
    // Not String.replace with a string: "$&" in new_string would be a pattern.
    current = current.split(oldString).join(newString)
  })
  return failures.length ? { failures } : { source: current }
}

const MISSING_HINT =
  'call get_composition and copy the text exactly, whitespace included.'
const ORDER_HINT =
  'The edits apply in order, so the text may be in a part that an edit before it changed.'
const VALUES_HINT =
  "A placed paragraph's values aren't in the source: they go in paragraphs."
const AMBIGUOUS_HINT =
  'add more of the surrounding text so that it occurs once, or set replace_all.'

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function describeFailure(failure: EditFailure): string {
  switch (failure.kind) {
    case 'empty':
      return 'old_string is empty.'
    case 'same':
      return 'old_string and new_string are the same.'
    case 'missing':
      return 'old_string was not found.'
    case 'ambiguous':
      return `old_string occurs ${failure.count} times.`
  }
}

/**
 * The error for the model: which of a call's edits don't apply (`applyEdits`),
 * and how to fix each kind. `total` is the number of edits the call had.
 */
export function describeFailures(
  failures: EditFailure[],
  total: number,
): string {
  const missing = failures.filter((f) => f.kind === 'missing')
  const ambiguous = failures.some((f) => f.kind === 'ambiguous')
  // The first edit has none before it.
  const afterAnother = missing.some((f) => f.index > 0)

  const single = total === 1 ? failures[0] : undefined
  if (single) {
    const hint =
      single.kind === 'missing'
        ? ` ${capitalise(MISSING_HINT)} ${VALUES_HINT}`
        : single.kind === 'ambiguous'
          ? ` ${capitalise(AMBIGUOUS_HINT)}`
          : ''
    return `Nothing was changed: ${describeFailure(single)}${hint}`
  }

  const one = failures.length === 1
  const lines = [
    `Nothing was changed: ${failures.length} of ${total} edits ${one ? "doesn't" : "don't"} apply. Fix ${one ? 'it' : 'them'} and send all the edits again.`,
    ...failures.map((f) => `- Edit ${f.index + 1}: ${describeFailure(f)}`),
  ]
  if (missing.length) {
    lines.push(
      `Not found: ${MISSING_HINT}${afterAnother ? ` ${ORDER_HINT}` : ''} ${VALUES_HINT}`,
    )
  }
  if (ambiguous) lines.push(`Several times: ${AMBIGUOUS_HINT}`)
  return lines.join('\n')
}
