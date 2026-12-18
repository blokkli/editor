import { describe, it, expect } from 'vitest'
import { formatMessage, refuse, linesOf } from './messages'

const LINES = linesOf(
  '<section>\r\n  <div class="card" onclick="open()">\n' +
    `  <p>${'word '.repeat(60)}<b onclick="x()">here</b> ${'more '.repeat(60)}</p>\n` +
    '</section>',
)

describe('formatMessage', () => {
  it("names the line and puts the line's text under it", () => {
    expect(
      formatMessage(
        { message: 'no event handlers', line: 2, column: 21 },
        LINES,
      ),
    ).toBe(
      'Line 2, column 21: no event handlers\n    2 | <div class="card" onclick="open()">',
    )
    expect(
      formatMessage({ message: 'no event handlers', line: 1 }, LINES),
    ).toBe('Line 1: no event handlers\n    1 | <section>')
  })

  it('keeps 120 characters of a long line, around the column', () => {
    const long = LINES[2]!
    const column = long.indexOf('<b onclick') + 1
    const text = formatMessage({ message: 'no', line: 3, column }, LINES)
    const excerpt = text.split('\n')[1]!.slice('    3 | '.length)
    expect(excerpt.startsWith('…')).toBe(true)
    expect(excerpt.endsWith('…')).toBe(true)
    expect(excerpt).toContain('<b onclick="x()">here</b>')
    expect(excerpt.length).toBe(122)
  })

  it('says a message without a line as a sentence, and nothing of a line the source lacks', () => {
    expect(formatMessage({ message: 'the source is empty' }, LINES)).toBe(
      'The source is empty',
    )
    expect(formatMessage({ message: 'gone', line: 9 }, LINES)).toBe(
      'Line 9: gone',
    )
    expect(formatMessage({ message: 'no lines', line: 2 })).toBe(
      'Line 2: no lines',
    )
  })
})

describe('refuse', () => {
  it('lists every message, each with its line', () => {
    expect(
      refuse(
        'Not saved.',
        [
          { message: 'no event handlers', line: 2, column: 21 },
          { message: 'a text is missing' },
        ],
        LINES,
      ),
    ).toEqual({
      error:
        'Not saved. Fix all of these and try again:\n' +
        '- Line 2, column 21: no event handlers\n    2 | <div class="card" onclick="open()">\n' +
        '- A text is missing',
    })
  })
})
