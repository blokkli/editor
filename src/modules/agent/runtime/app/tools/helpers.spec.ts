// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { resolveDefinitionString } from '#blokkli/editor/helpers/options'
import {
  applyOperations,
  applyOperationsTraced,
  applySelectorOperation,
  buildBlockOptionsMapFromDefinitions,
  extractOptionLabels,
  type LabelResolver,
} from './helpers'

/**
 * `applySelectorOperation` parses the whole field, replaces one element's
 * innerHTML and serializes everything back. That round-trip is only safe when
 * the parser reproduces its input exactly.
 *
 * It used to be handed the RENDERED value, which had already been through the
 * browser's parser, so re-parsing was a no-op. It is now handed the RAW stored
 * value, where the parser can restructure content it was never asked to touch.
 * When the round-trip is not faithful the operation must decline rather than
 * rewrite untouched content — a visible no-op instead of silent corruption.
 */
describe('applySelectorOperation', () => {
  it('applies the replacement when the value round-trips faithfully', () => {
    expect(
      applySelectorOperation('<p>A</p><p>Alt</p>', 'p:nth-child(2)', 'Neu'),
    ).toBe('<p>A</p><p>Neu</p>')
  })

  it('does not nest following content into a self-closed custom element', () => {
    // `<drupal-media … />` is not void HTML: the parser treats it as an open
    // tag and swallows every following sibling into it.
    const stored = '<drupal-media data-uuid="x" /><p>After</p>'
    expect(applySelectorOperation(stored, 'p', 'Neu')).toBe(
      '<drupal-media data-uuid="x" /><p>Neu</p>',
    )
  })

  it('does not destroy a table-row fragment', () => {
    // `<tr>` cannot live directly in <body>; the parser drops the tags and
    // keeps only the text.
    const stored = '<tr><td>A</td></tr>'
    expect(applySelectorOperation(stored, 'td', 'Neu')).toContain('<td>')
  })

  it('leaves an untouched sibling byte-identical', () => {
    const stored = "<p>A<br />B</p><p class='intro'>Alt</p>"
    const result = applySelectorOperation(stored, 'p:nth-child(2)', 'Neu')
    expect(result).toContain('<p>A<br />B</p>')
  })

  it('preserves entities in untouched content', () => {
    const stored = '<p>Preis 10 &mdash; inkl. &quot;MwSt&quot;</p><p>Alt</p>'
    const result = applySelectorOperation(stored, 'p:nth-child(2)', 'Neu')
    expect(result).toContain('&mdash;')
    expect(result).toContain('&quot;')
  })

  it('preserves a top-level HTML comment', () => {
    const stored = '<!-- TODO --><p>Alt</p>'
    const result = applySelectorOperation(stored, 'p', 'Neu')
    expect(result).toContain('<!-- TODO -->')
  })

  it('inserts a replacement with dollar signs verbatim', () => {
    // String.replace() would read `$$`, `$&`, `` $` `` and `$'` as patterns.
    const replacement = "Von $$ bis $$$, $& und $` oder $'"
    expect(
      applySelectorOperation(
        '<p>Davor</p><p>Alt</p><p>Danach</p>',
        'p:nth-child(2)',
        replacement,
      ),
    ).toBe(`<p>Davor</p><p>${replacement}</p><p>Danach</p>`)
  })
})

describe('applyOperations', () => {
  it('does not corrupt the field when a selector operation cannot apply safely', () => {
    const stored = '<drupal-media data-uuid="x" /><p>Alt</p>'
    const result = applyOperations(stored, [
      { search: 'p', replace: 'Neu', selector: true },
    ])
    expect(result).not.toContain('</drupal-media>')
  })

  it('still applies plain search/replace operations verbatim', () => {
    expect(
      applyOperations('<p>Preis 10 &mdash; alt</p>', [
        { search: 'alt', replace: 'neu' },
      ]),
    ).toBe('<p>Preis 10 &mdash; neu</p>')
  })

  // Forms save a text with `\r\n`. The model writes `\n`, and so does the HTML
  // parser.
  describe('on a text with Windows line endings', () => {
    it('removes a line with its line break', () => {
      expect(
        applyOperations('A\r\nTwo.\r\nC', [{ search: 'Two.\n', replace: '' }]),
      ).toBe('A\r\nC')
    })

    it('gives the replacement the same line endings', () => {
      expect(
        applyOperations('<p>A</p>\r\n\r\n<p>B</p>\r\n', [
          { search: '<p>A</p>\n\n', replace: '<p>1</p>\n<p>2</p>\n\n' },
        ]),
      ).toBe('<p>1</p>\r\n<p>2</p>\r\n\r\n<p>B</p>\r\n')
    })

    it('finds an element with line breaks by its selector', () => {
      expect(
        applyOperations('<p>A</p>\r\n<ul>\r\n<li>B</li>\r\n</ul>', [
          { search: 'ul', replace: '\n<li>C</li>\n', selector: true },
        ]),
      ).toBe('<p>A</p>\r\n<ul>\r\n<li>C</li>\r\n</ul>')
    })

    it('leaves it as it is when nothing is found', () => {
      const stored = '<p>A</p>\r\n<p>B</p>'
      expect(applyOperations(stored, [{ search: 'C\n', replace: 'D\n' }])).toBe(
        stored,
      )
    })
  })

  it("takes an operation's Windows line endings as line feeds", () => {
    expect(
      applyOperations('A\nTwo.\nC', [
        { search: 'Two.\r\n', replace: '2.\r\n' },
      ]),
    ).toBe('A\n2.\nC')
  })

  it('changes no other line of a text with both line endings', () => {
    expect(
      applyOperations('A\r\nTwo.\nC\r\nD', [
        { search: 'Two.\n', replace: '2.\n' },
      ]),
    ).toBe('A\r\n2.\nC\r\nD')
  })
})

/**
 * A definition's labels are a text, or one per language (`{ en, de }`). The
 * model gets the one of the user's interface language, as the options form
 * shows it: never the object, and never "[object Object]".
 */
describe('the labels of options', () => {
  const german: LabelResolver = (value) => resolveDefinitionString(value, 'de')

  it("resolves a choice's label of every kind of choice", () => {
    expect(
      extractOptionLabels(
        {
          options: {
            plain: 'Plain',
            perLanguage: { en: 'Switzerland', de: 'Schweiz' },
            withLabel: { label: 'One column', columns: [1] },
            withLabelPerLanguage: {
              label: { en: 'Two columns', de: 'Zwei Spalten' },
              columns: [1, 1],
            },
          },
        },
        german,
      ),
    ).toEqual({
      plain: 'Plain',
      perLanguage: 'Schweiz',
      withLabel: 'One column',
      withLabelPerLanguage: 'Zwei Spalten',
    })
  })

  it('has no choices for an option without them', () => {
    expect(extractOptionLabels({ type: 'text' }, german)).toBeUndefined()
  })

  it("resolves an option's own label and description", () => {
    expect(
      buildBlockOptionsMapFromDefinitions(
        {
          columns: {
            type: 'radios',
            label: { en: 'Columns', de: 'Spalten' },
            description: { en: 'How many', de: 'Wie viele' },
            default: '2',
            options: {
              '2': { label: { en: 'Two', de: 'Zwei' } },
              '3': { label: { en: 'Three', de: 'Drei' } },
            },
          },
          rows: { type: 'number', label: 'Rows', default: 1, min: 0, max: 8 },
        },
        german,
      ),
    ).toEqual({
      columns: {
        type: 'radios',
        label: 'Spalten',
        description: 'Wie viele',
        currentValue: '2',
        options: { '2': 'Zwei', '3': 'Drei' },
      },
      rows: { type: 'number', label: 'Rows', currentValue: 1, min: 0, max: 8 },
    })
  })
})

/**
 * An operation that finds nothing changes nothing. Who applies them has to
 * know which did: the rewrite's stream counts them, and the model is told
 * which of its own to correct.
 */
describe('applyOperationsTraced', () => {
  it('names none when every operation finds its text', () => {
    expect(
      applyOperationsTraced('<p>One two three</p>', [
        { search: 'One', replace: '1' },
        { search: 'three', replace: '3' },
      ]),
    ).toEqual({ value: '<p>1 two 3</p>', unmatched: [] })
  })

  it('names an operation whose search is not in the text', () => {
    expect(
      applyOperationsTraced('<p>One two three</p>', [
        { search: 'One', replace: '1' },
        { search: 'four', replace: '4' },
      ]),
    ).toEqual({ value: '<p>1 two three</p>', unmatched: [1] })
  })

  it('does not name a search that only differs in its whitespace', () => {
    expect(
      applyOperationsTraced('<p>One\n  two three</p>', [
        { search: 'One two', replace: '1 2' },
      ]),
    ).toEqual({ value: '<p>1 2 three</p>', unmatched: [] })
  })

  it('does not name an operation that replaces a text by itself', () => {
    expect(
      applyOperationsTraced('<p>One</p>', [{ search: 'One', replace: 'One' }]),
    ).toEqual({ value: '<p>One</p>', unmatched: [] })
  })

  it('names a selector that finds no element', () => {
    expect(
      applyOperationsTraced('<p>One</p>', [
        { search: 'h2', replace: 'Two', selector: true },
        { search: 'p', replace: 'Three', selector: true },
      ]),
    ).toEqual({ value: '<p>Three</p>', unmatched: [0] })
  })

  it('names what follows an operation that removed its text', () => {
    // Applied in order: the second one's text is gone by then.
    expect(
      applyOperationsTraced('<p>One two</p>', [
        { search: 'One two', replace: 'Three' },
        { search: 'two', replace: '2' },
      ]),
    ).toEqual({ value: '<p>Three</p>', unmatched: [1] })
  })
})
