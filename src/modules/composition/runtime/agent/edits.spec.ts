import { describe, it, expect } from 'vitest'
import { applyEdits, describeFailures } from './edits'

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
    expect(applied).toEqual({
      source: SOURCE.replace('<h2>', '<h2 class="title big">').replace(
        '.hero { padding: var(--space-m); }',
        '.hero { padding: var(--space-l); }\n.title { margin: 0; }',
      ),
    })
  })

  it('leaves the source as it is without edits', () => {
    expect(applyEdits(SOURCE, [])).toEqual({ source: SOURCE })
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
    ).toEqual({ source: SOURCE.replaceAll('class="lead"', 'class="intro"') })

    expect(
      applyEdits(SOURCE, [
        { old_string: 'class="gone"', new_string: 'x', replace_all: true },
      ]),
    ).toEqual({ failures: [{ index: 0, kind: 'missing' }] })
  })

  it('takes new_string literally: no replacement patterns, and not what it adds as a match', () => {
    expect(
      applyEdits('<p>a</p>', [{ old_string: 'a', new_string: "$& $1 $' $$" }]),
    ).toEqual({ source: "<p>$& $1 $' $$</p>" })
    // The second "a" comes from the edit itself: replace_all doesn't loop.
    expect(
      applyEdits('<i>a</i>', [
        { old_string: 'a', new_string: 'aa', replace_all: true },
      ]),
    ).toEqual({ source: '<i>aa</i>' })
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
