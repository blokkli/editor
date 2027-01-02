import type { EditHints, TextRange } from '#blokkli/agent/shared/textEdits'

/**
 * What `edit_composition` tells the model about an `old_string` that isn't
 * in the source.
 */
export const EDIT_HINTS: EditHints = {
  missing:
    'call get_composition and copy the text exactly, whitespace included.',
  also: "A placed paragraph's values aren't in the source: they go in paragraphs.",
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
  ranges: TextRange[],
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
