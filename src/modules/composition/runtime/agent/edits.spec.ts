import { describe, it, expect } from 'vitest'
import { applyEdits, changedParts, describeFailures } from './edits'

const SOURCE = `<section class="hero">
  <h2>{{ texts.title }}</h2>
  <p class="lead">{{ texts.lead }}</p>
  <p class="lead">{{ texts.more }}</p>
</section>
<style>
.hero { padding: var(--space-m); }
.lead { color: var(--color-text); }
</style>`

describe('applyEdits', () => {
  it('applies the edits in order, each to what the ones before left', () => {
    const applied = applyEdits(SOURCE, [
      { old_string: '<h2>', new_string: '<h2 class="title">' },
      // Only there after the first edit.
      { old_string: 'class="title"', new_string: 'class="title big"' },
      {
        old_string: '.hero { padding: var(--space-m); }',
        new_string: '.hero { padding: var(--space-l); }\n.title { margin: 0; }',
      },
    ])
    expect(applied).toMatchObject({
      source: SOURCE.replace('<h2>', '<h2 class="title big">').replace(
        '.hero { padding: var(--space-m); }',
        '.hero { padding: var(--space-l); }\n.title { margin: 0; }',
      ),
    })
  })

  it('leaves the source as it is without edits', () => {
    expect(applyEdits(SOURCE, [])).toMatchObject({ source: SOURCE })
  })

  it('wants an old_string that occurs once, or replace_all', () => {
    expect(
      applyEdits(SOURCE, [
        { old_string: 'class="lead"', new_string: 'class="intro"' },
      ]),
    ).toEqual({ failures: [{ index: 0, kind: 'ambiguous', count: 2 }] })

    expect(
      applyEdits(SOURCE, [
        {
          old_string: 'class="lead"',
          new_string: 'class="intro"',
          replace_all: true,
        },
      ]),
    ).toMatchObject({
      source: SOURCE.replaceAll('class="lead"', 'class="intro"'),
    })

    expect(
      applyEdits(SOURCE, [
        { old_string: 'class="gone"', new_string: 'x', replace_all: true },
      ]),
    ).toEqual({ failures: [{ index: 0, kind: 'missing' }] })
  })

  it('takes new_string literally: no replacement patterns, and not what it adds as a match', () => {
    expect(
      applyEdits('<p>a</p>', [{ old_string: 'a', new_string: "$& $1 $' $$" }]),
    ).toMatchObject({ source: "<p>$& $1 $' $$</p>" })
    // The second "a" comes from the edit itself: replace_all doesn't loop.
    expect(
      applyEdits('<i>a</i>', [
        { old_string: 'a', new_string: 'aa', replace_all: true },
      ]),
    ).toMatchObject({ source: '<i>aa</i>' })
  })

  it('refuses an empty old_string and one equal to its new_string', () => {
    expect(
      applyEdits(SOURCE, [
        { old_string: '', new_string: '<hr />' },
        { old_string: '<h2>', new_string: '<h2>' },
      ]),
    ).toEqual({
      failures: [
        { index: 0, kind: 'empty' },
        { index: 1, kind: 'same' },
      ],
    })
  })

  it("names every edit that doesn't apply, trying those after a failed one", () => {
    expect(
      applyEdits(SOURCE, [
        { old_string: '<h2>', new_string: '<h3>' },
        { old_string: '<h4>', new_string: '<h5>' },
        // Applies: the failed edit before it changed nothing.
        { old_string: '</h2>', new_string: '</h3>' },
        { old_string: 'class="lead"', new_string: 'class="intro"' },
        // Builds on the first, which applied.
        { old_string: '<h3>', new_string: '<h3 id="top">' },
      ]),
    ).toEqual({
      failures: [
        { index: 1, kind: 'missing' },
        { index: 3, kind: 'ambiguous', count: 2 },
      ],
    })
  })

  it('names an edit that builds on a failed one too', () => {
    expect(
      applyEdits(SOURCE, [
        { old_string: '<h4>', new_string: '<h4 class="title">' },
        { old_string: 'class="title"', new_string: 'class="title big"' },
      ]),
    ).toEqual({
      failures: [
        { index: 0, kind: 'missing' },
        { index: 1, kind: 'missing' },
      ],
    })
  })
})

describe('the ranges applyEdits changed', () => {
  /** The text of each range, in the new source. */
  const changed = (source: string, edits: Parameters<typeof applyEdits>[1]) => {
    const applied = applyEdits(source, edits)
    if (!('source' in applied)) throw new Error('not applied')
    return applied.ranges.map(([from, to]) => applied.source.slice(from, to))
  }

  it('are where the new strings are, in the new source', () => {
    expect(
      changed('one two three four', [
        { old_string: 'two', new_string: 'TWO!' },
        { old_string: 'four', new_string: '4' },
      ]),
    ).toEqual(['TWO!', '4'])
  })

  it('move along with an edit before them, and stay with one after them', () => {
    expect(
      changed('one two three four', [
        { old_string: 'three', new_string: '3' },
        // Before the first: moves it. Longer, then shorter.
        { old_string: 'one', new_string: 'number 1' },
        { old_string: 'two', new_string: '2' },
        // After all of them.
        { old_string: 'four', new_string: 'number 4' },
      ]),
    ).toEqual(['number 1', '2', '3', 'number 4'])
  })

  it('grow with an edit inside or across them', () => {
    expect(
      changed('<p>text</p>', [
        { old_string: 'text', new_string: 'some new words' },
        // Inside the first range.
        { old_string: 'new', new_string: 'brand-new' },
        // Across its end.
        { old_string: 'words</p>', new_string: 'lines</p>\n' },
      ]),
    ).toEqual(['some brand-new lines</p>\n'])
  })

  it('leave out what an edit repeats around its change', () => {
    expect(
      changed('<ul>\n  <li>a</li>\n  <li>z</li>\n</ul>', [
        {
          old_string: '<ul>\n  <li>a</li>\n  <li>z</li>',
          new_string: '<ul>\n  <li>b</li>\n  <li>c</li>\n  <li>z</li>',
        },
      ]),
    ).toEqual(['b</li>\n  <li>c'])
    // What both ends could claim counts once.
    expect(changed('aa', [{ old_string: 'aa', new_string: 'aaa' }])).toEqual([
      'a',
    ])
  })

  it('are one per place of a replace_all, and empty for a deletion', () => {
    expect(
      changed('a-b-a-b-a', [
        { old_string: 'a', new_string: 'AA', replace_all: true },
      ]),
    ).toEqual(['AA', 'AA', 'AA'])
    const applied = applyEdits('keep drop keep', [
      { old_string: ' drop', new_string: '' },
    ])
    expect(applied).toEqual({ source: 'keep keep', ranges: [[4, 4]] })
  })

  it("take an edit's line endings as the compiler stores them", () => {
    expect(
      applyEdits('<p>\n  a\n</p>', [
        { old_string: '<p>\r\n  a', new_string: '<p>\r\n  b\r\n  c' },
      ]),
    ).toEqual({ source: '<p>\n  b\n  c\n</p>', ranges: [[6, 11]] })
  })
})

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

describe('describeFailures', () => {
  it('says what is wrong with a single edit', () => {
    expect(describeFailures([{ index: 0, kind: 'missing' }], 1)).toBe(
      "Nothing was changed: old_string was not found. Call get_composition and copy the text exactly, whitespace included. A placed paragraph's values aren't in the source: they go in paragraphs.",
    )
    expect(
      describeFailures([{ index: 0, kind: 'ambiguous', count: 3 }], 1),
    ).toBe(
      'Nothing was changed: old_string occurs 3 times. Add more of the surrounding text so that it occurs once, or set replace_all.',
    )
    expect(describeFailures([{ index: 0, kind: 'empty' }], 1)).toBe(
      'Nothing was changed: old_string is empty.',
    )
    expect(describeFailures([{ index: 0, kind: 'same' }], 1)).toBe(
      'Nothing was changed: old_string and new_string are the same.',
    )
  })

  it('lists the edits by their number, and each hint once', () => {
    expect(
      describeFailures(
        [
          { index: 1, kind: 'missing' },
          { index: 2, kind: 'missing' },
          { index: 3, kind: 'ambiguous', count: 2 },
          { index: 5, kind: 'same' },
        ],
        6,
      ),
    ).toBe(
      [
        "Nothing was changed: 4 of 6 edits don't apply. Fix them and send all the edits again.",
        '- Edit 2: old_string was not found.',
        '- Edit 3: old_string was not found.',
        '- Edit 4: old_string occurs 2 times.',
        '- Edit 6: old_string and new_string are the same.',
        "Not found: call get_composition and copy the text exactly, whitespace included. The edits apply in order, so the text may be in a part that an edit before it changed. A placed paragraph's values aren't in the source: they go in paragraphs.",
        'Several times: add more of the surrounding text so that it occurs once, or set replace_all.',
      ].join('\n'),
    )
  })

  it("leaves out the hint about the order for the first edit, and says one edit doesn't apply", () => {
    expect(describeFailures([{ index: 0, kind: 'missing' }], 3)).toBe(
      [
        "Nothing was changed: 1 of 3 edits doesn't apply. Fix it and send all the edits again.",
        '- Edit 1: old_string was not found.',
        "Not found: call get_composition and copy the text exactly, whitespace included. A placed paragraph's values aren't in the source: they go in paragraphs.",
      ].join('\n'),
    )
  })
})
