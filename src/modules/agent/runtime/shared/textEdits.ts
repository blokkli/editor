/**
 * Replacements of text inside a longer text, as the agent's tools take them:
 * `edit_composition` for a composition's source, `retry_tool_call` for a
 * string of a refused call's input.
 */

/** One replacement in a text. */
export type TextEdit = {
  old_string: string
  new_string: string
  replace_all?: boolean
}

/** Why an edit doesn't apply. `index` is its place in the list, from 0. */
export type EditFailure =
  | { index: number; kind: 'empty' | 'same' | 'missing' }
  | { index: number; kind: 'ambiguous'; count: number }

/** A stretch of a text, by the offsets of its start and its end. */
export type TextRange = [from: number, to: number]

/** Where `needle` occurs in `haystack`, one after another. */
function occurrences(haystack: string, needle: string): number[] {
  const found: number[] = []
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    found.push(index)
    index = haystack.indexOf(needle, index + needle.length)
  }
  return found
}

/**
 * A text with `\n` for every line's end. Texts are compared that way (a
 * composition's compiler stores it): an edit's strings must mean the same.
 */
export function unixLines(text: string): string {
  return text.replace(/\r\n?/g, '\n')
}

/**
 * How much two strings share at their start, and then at their end: what an
 * edit repeats around its change, to say where it is.
 */
function sharedEnds(a: string, b: string): [start: number, end: number] {
  const max = Math.min(a.length, b.length)
  let start = 0
  while (start < max && a[start] === b[start]) start++
  let end = 0
  while (end < max - start && a[a.length - 1 - end] === b[b.length - 1 - end]) {
    end++
  }
  return [start, end]
}

/**
 * The changed ranges after `length` characters at `at` became `size`: those
 * before stay, those after move, and those it reaches into become one with it.
 */
function replaceRange(
  ranges: TextRange[],
  at: number,
  length: number,
  size: number,
): TextRange[] {
  const delta = size - length
  let from = at
  let to = at + length
  const next: TextRange[] = []
  for (const [start, end] of ranges) {
    if (end <= at) next.push([start, end])
    else if (start >= at + length) next.push([start + delta, end + delta])
    else {
      from = Math.min(from, start)
      to = Math.max(to, end)
    }
  }
  next.push([from, to + delta])
  return next.sort((a, b) => a[0] - b[0])
}

/**
 * Applies edits to a text, in order: each to the text as the edits before it
 * left it. An `old_string` must occur exactly once in it, unless its edit has
 * `replace_all`; `new_string` is taken literally.
 *
 * All or nothing: when an edit doesn't apply, the result is every edit that
 * doesn't, and no text. The edits after a failed one are still tried, on the
 * text without it, so that one call names all there is to fix. An edit that
 * builds on a failed one is then named too.
 *
 * With the new text come the ranges of it that the edits changed: where
 * `new_string` differs from `old_string`.
 */
export function applyEdits(
  text: string,
  edits: TextEdit[],
): { text: string; ranges: TextRange[] } | { failures: EditFailure[] } {
  const failures: EditFailure[] = []
  let current = unixLines(text)
  let ranges: TextRange[] = []
  edits.forEach((edit, index) => {
    const oldString = unixLines(edit.old_string)
    const newString = unixLines(edit.new_string)
    if (oldString === '') {
      failures.push({ index, kind: 'empty' })
      return
    }
    if (oldString === newString) {
      failures.push({ index, kind: 'same' })
      return
    }
    const places = occurrences(current, oldString)
    if (!places.length) {
      failures.push({ index, kind: 'missing' })
      return
    }
    if (places.length > 1 && !edit.replace_all) {
      failures.push({ index, kind: 'ambiguous', count: places.length })
      return
    }
    // What changed is what differs: not the text around it that both have.
    const [start, end] = sharedEnds(oldString, newString)
    // From the last place to the first: the places before one stay where
    // they are. Sliced, not String.replace: "$&" in new_string is no pattern.
    for (const at of places.reverse()) {
      current =
        current.slice(0, at) + newString + current.slice(at + oldString.length)
      ranges = replaceRange(
        ranges,
        at + start,
        oldString.length - start - end,
        newString.length - start - end,
      )
    }
  })
  return failures.length ? { failures } : { text: current, ranges }
}

/**
 * What a tool tells its model about an `old_string` that wasn't found: where
 * the exact text is to be read.
 */
export type EditHints = {
  /**
   * What to do, as the rest of a sentence: "call get_composition and copy
   * the text exactly, whitespace included."
   */
  missing: string
  /** A sentence more, on what else the text may have been mistaken for. */
  also?: string
}

const ORDER_HINT =
  'The edits apply in order, so the text may be in a part that an edit before it changed.'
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
  hints: EditHints,
): string {
  const missing = failures.filter((f) => f.kind === 'missing')
  const ambiguous = failures.some((f) => f.kind === 'ambiguous')
  // The first edit has none before it.
  const afterAnother = missing.some((f) => f.index > 0)
  const also = hints.also ? ` ${hints.also}` : ''

  const single = total === 1 ? failures[0] : undefined
  if (single) {
    const hint =
      single.kind === 'missing'
        ? ` ${capitalise(hints.missing)}${also}`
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
      `Not found: ${hints.missing}${afterAnother ? ` ${ORDER_HINT}` : ''}${also}`,
    )
  }
  if (ambiguous) lines.push(`Several times: ${AMBIGUOUS_HINT}`)
  return lines.join('\n')
}
