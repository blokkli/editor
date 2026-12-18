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

/** A stretch of a source, by the offsets of its start and its end. */
export type SourceRange = [from: number, to: number]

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

/** The compiler stores `\n`: an edit's strings must mean the same. */
function unixLines(text: string): string {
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
  ranges: SourceRange[],
  at: number,
  length: number,
  size: number,
): SourceRange[] {
  const delta = size - length
  let from = at
  let to = at + length
  const next: SourceRange[] = []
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
 * Applies edits to a composition's source, in order: each to the source as the
 * edits before it left it. An `old_string` must occur exactly once in it,
 * unless its edit has `replace_all`; `new_string` is taken literally.
 *
 * All or nothing: when an edit doesn't apply, the result is every edit that
 * doesn't, and no source. The edits after a failed one are still tried, on the
 * source without it, so that one call names all there is to fix. An edit that
 * builds on a failed one is then named too.
 *
 * With the new source come the ranges of it that the edits changed: where
 * `new_string` differs from `old_string` (`changedParts` shows them to the
 * model).
 */
export function applyEdits(
  source: string,
  edits: CompositionEdit[],
): { source: string; ranges: SourceRange[] } | { failures: EditFailure[] } {
  const failures: EditFailure[] = []
  let current = unixLines(source)
  let ranges: SourceRange[] = []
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
  return failures.length ? { failures } : { source: current, ranges }
}

/** The lines around a change that the model sees with it. */
const CONTEXT_LINES = 10
/** A longer change shows only its first and last lines: the model wrote it. */
const LONG_CHANGE_LINES = 40
const LONG_CHANGE_SHOWN = 3
const MAX_PARTS = 10

/** A part of the source as an edit's result shows it. */
export type ChangedPart = {
  /** The number of its first line, from 1. */
  line: number
  /** Its lines, as they are in the source. */
  text: string
}

/**
 * What an edit's result shows of the new source: the changed lines with the
 * lines around them, so that the model goes on from its read and its edits,
 * without reading again. Parts that touch are one. The whole source when the
 * parts cover more than half of it.
 */
export function changedParts(
  source: string,
  ranges: SourceRange[],
): { lines: number; changed: ChangedPart[]; more?: number } {
  const lines = source.split('\n')
  if (!ranges.length) return { lines: lines.length, changed: [] }

  // The line each offset is on, from 0.
  const starts: number[] = [0]
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') starts.push(i + 1)
  }
  const lineAt = (offset: number) => {
    let low = 0
    let high = starts.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (starts[mid]! <= offset) low = mid
      else high = mid - 1
    }
    return low
  }

  const last = lines.length - 1
  const spans: [number, number][] = []
  for (const [from, to] of ranges) {
    const first = lineAt(from)
    const end = lineAt(to > from ? to - 1 : from)
    if (end - first + 1 > LONG_CHANGE_LINES) {
      spans.push([first - CONTEXT_LINES, first + LONG_CHANGE_SHOWN - 1])
      spans.push([end - LONG_CHANGE_SHOWN + 1, end + CONTEXT_LINES])
    } else {
      spans.push([first - CONTEXT_LINES, end + CONTEXT_LINES])
    }
  }

  const merged: [number, number][] = []
  for (const [from, to] of spans
    .map(([a, b]): [number, number] => [Math.max(0, a), Math.min(last, b)])
    .sort((a, b) => a[0] - b[0])) {
    const before = merged[merged.length - 1]
    if (before && from <= before[1] + 1) before[1] = Math.max(before[1], to)
    else merged.push([from, to])
  }

  const shown = merged.reduce((sum, [from, to]) => sum + to - from + 1, 0)
  if (shown * 2 > lines.length) {
    return { lines: lines.length, changed: [{ line: 1, text: source }] }
  }
  const changed = merged.slice(0, MAX_PARTS).map(([from, to]) => ({
    line: from + 1,
    text: lines.slice(from, to + 1).join('\n'),
  }))
  return {
    lines: lines.length,
    changed,
    ...(merged.length > MAX_PARTS ? { more: merged.length - MAX_PARTS } : {}),
  }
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
