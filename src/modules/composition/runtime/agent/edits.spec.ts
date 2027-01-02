import { describe, it, expect } from 'vitest'
import { describeFailures } from '#blokkli/agent/shared/textEdits'
import { changedParts, EDIT_HINTS } from './edits'

describe('changedParts', () => {
  const lines = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => `line ${from + i}`)
  const SOURCE = lines(1, 100).join('\n')
  /** The range of whole lines, by their numbers. */
  const range = (from: number, to: number): [number, number] => {
    const all = SOURCE.split('\n')
    const start = all.slice(0, from - 1).join('\n').length + (from > 1 ? 1 : 0)
    return [start, all.slice(0, to).join('\n').length]
  }

  it('gives the changed lines with 10 around them, and where they start', () => {
    expect(changedParts(SOURCE, [range(40, 41)])).toEqual({
      lines: 100,
      changed: [{ line: 30, text: lines(30, 51).join('\n') }],
    })
  })

  it('stops at the first and the last line', () => {
    expect(changedParts(SOURCE, [range(2, 2), range(99, 99)])).toEqual({
      lines: 100,
      changed: [
        { line: 1, text: lines(1, 12).join('\n') },
        { line: 89, text: lines(89, 100).join('\n') },
      ],
    })
  })

  it('makes one part of parts that touch or overlap', () => {
    expect(changedParts(SOURCE, [range(20, 20), range(41, 41)])).toEqual({
      lines: 100,
      changed: [{ line: 10, text: lines(10, 51).join('\n') }],
    })
    // A line between them: two parts.
    expect(
      changedParts(SOURCE, [range(20, 20), range(42, 42)]).changed,
    ).toHaveLength(2)
  })

  it('shows a deletion by the lines around it', () => {
    const [at] = range(50, 50)
    expect(changedParts(SOURCE, [[at, at]])).toEqual({
      lines: 100,
      changed: [{ line: 40, text: lines(40, 60).join('\n') }],
    })
  })

  it('shows the first and the last 3 lines of a change of more than 40', () => {
    const long = lines(1, 400).join('\n')
    const all = long.split('\n')
    const start = all.slice(0, 99).join('\n').length + 1
    const end = all.slice(0, 200).join('\n').length
    // Lines 100 to 200 changed.
    expect(changedParts(long, [[start, end]])).toEqual({
      lines: 400,
      changed: [
        { line: 90, text: lines(90, 102).join('\n') },
        { line: 198, text: lines(198, 210).join('\n') },
      ],
    })
  })

  it('gives the whole source when the parts cover most of it', () => {
    const short = lines(1, 30).join('\n')
    const start = short.indexOf('line 15')
    expect(changedParts(short, [[start, start + 7]])).toEqual({
      lines: 30,
      changed: [{ line: 1, text: short }],
    })
  })

  it('gives at most 10 parts, and counts the rest', () => {
    const long = lines(1, 2000).join('\n')
    const all = long.split('\n')
    const at = (line: number): [number, number] => {
      const start = all.slice(0, line - 1).join('\n').length + 1
      return [start, start + 4]
    }
    const ranges = Array.from({ length: 13 }, (_, i) => at(100 + i * 100))
    const parts = changedParts(long, ranges)
    expect(parts.changed).toHaveLength(10)
    expect(parts.more).toBe(3)
    expect(parts.changed[9]!.line).toBe(990)
  })

  it('has nothing for a call without edits', () => {
    expect(changedParts(SOURCE, [])).toEqual({ lines: 100, changed: [] })
  })
})

describe("the hints for an edit that doesn't apply", () => {
  it('say where the source is read, and where values go', () => {
    expect(
      describeFailures([{ index: 0, kind: 'missing' }], 1, EDIT_HINTS),
    ).toBe(
      "Nothing was changed: old_string was not found. Call get_composition and copy the text exactly, whitespace included. A placed paragraph's values aren't in the source: they go in paragraphs.",
    )
  })
})
