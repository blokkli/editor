// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderedText, showsMoreThan } from './index'

function element(html: string): HTMLElement {
  const holder = document.createElement('div')
  holder.innerHTML = html
  return holder.firstElementChild as HTMLElement
}

describe('what an element of the page shows', () => {
  it('is its markup as Markdown, its own tag too', async () => {
    expect(await renderedText(element('<h2>A <em>section</em></h2>'))).toBe(
      '## A _section_',
    )
  })

  it('leaves out the paragraphs inside it: they are told on their own', async () => {
    expect(
      await renderedText(
        element(
          '<section><h2>Related</h2>' +
            '<div data-bk-uuid="a"><p>A text of its own.</p></div>' +
            '<ul><li data-bk-uuid="b"><a href="/en/a">A link</a></li></ul>' +
            '<p>After.</p></section>',
        ),
      ),
    ).toBe('## Related\n\nAfter.')
  })

  it('leaves out what is hidden, and styles and scripts', async () => {
    expect(
      await renderedText(
        element(
          '<div><p>Shown.</p><p hidden>Hidden.</p>' +
            '<span aria-hidden="true">Decoration</span>' +
            '<style>.a { color: red }</style><script>let a = 1</script></div>',
        ),
      ),
    ).toBe('Shown.')
  })

  // A link to the page itself has the editor's parameter with the page's
  // UUID: nothing a visitor gets, and a UUID that is no paragraph's.
  it("has a link's address without the editor's parameter", async () => {
    const uuid = 'c9eacc72-dffb-57fd-9803-e2b7783e18e2'
    expect(
      await renderedText(
        element(
          '<p>' +
            `<a href="/en/events?blokkliEditing=${uuid}">All</a> ` +
            `<a href="/en/events?blokkliEditing=${uuid}&category=sport">Sport</a> ` +
            `<a href="/en/events?category=sport&blokkliEditing=${uuid}#list">List</a>` +
            '</p>',
        ),
      ),
    ).toBe(
      '[All](/en/events) [Sport](/en/events?category=sport) [List](/en/events?category=sport#list)',
    )
  })

  it('is empty for an element that shows nothing of its own', async () => {
    expect(
      await renderedText(
        element('<div><div data-bk-uuid="a"><p>A text.</p></div></div>'),
      ),
    ).toBe('')
  })

  it("doesn't change the page", async () => {
    const page = element(
      '<div><p hidden>Hidden.</p><div data-bk-uuid="a">A text.</div></div>',
    )
    const before = page.outerHTML
    await renderedText(page)
    expect(page.outerHTML).toBe(before)
  })
})

// A paragraph's own text isn't all it shows where its type takes content
// from elsewhere: an option (a notice's label, a date, the list of a teaser
// list), its own code (a fragment), a composition's structure. The read then
// has what it shows too.
describe('whether an element shows more than the texts of its own', () => {
  const markup = (value: string) => ({ value, fieldType: 'markup' as const })
  const plain = (value: string) => ({ value, fieldType: 'plain' as const })

  it('is false for a text that shows its text', () => {
    expect(
      showsMoreThan(
        element(
          '<div data-bk-uuid="a"><div class="rich"><p>One <strong>two</strong> &amp; three.</p><ol><li>Four</li></ol></div></div>',
        ),
        [
          markup(
            '<p>One <strong>two</strong> &amp; three.</p><ol><li>Four</li></ol>',
          ),
        ],
      ),
    ).toBe(false)
  })

  it("is true for a label that the text doesn't have", () => {
    expect(
      showsMoreThan(
        element(
          '<div data-bk-uuid="a"><span>Warning</span><p>Wait for the permit.</p></div>',
        ),
        [markup('<p>Wait for the permit.</p>')],
      ),
    ).toBe(true)
  })

  it('is true for a list below a title of its own', () => {
    expect(
      showsMoreThan(
        element(
          '<section data-bk-uuid="a"><h2>From the town hall</h2>' +
            '<a href="/en/news/budget"><h3>The budget</h3></a></section>',
        ),
        [plain('From the town hall')],
      ),
    ).toBe(true)
  })

  // A date and a price are numbers.
  it('is true for a number', () => {
    expect(
      showsMoreThan(
        element(
          '<div data-bk-uuid="a"><h2>The assembly</h2><p>30 June</p></div>',
        ),
        [plain('The assembly'), plain('In June')],
      ),
    ).toBe(true)
  })

  it('takes the texts together, in any order and case', () => {
    expect(
      showsMoreThan(
        element(
          '<div data-bk-uuid="a"><p>POLITICS</p><h2>The assembly</h2><p>Voters decide.</p></div>',
        ),
        [
          markup('<p>Voters decide.</p>'),
          plain('Politics'),
          plain('The assembly'),
        ],
      ),
    ).toBe(false)
  })

  // A site that hyphenates its texts would get every one of them twice.
  it("doesn't count a soft hyphen or a zero-width space", () => {
    expect(
      showsMoreThan(
        element(
          '<h2 data-bk-uuid="a">Ge\u00ADmeinde\u00ADver\u200Bsammlung</h2>',
        ),
        [plain('Gemeindeversammlung')],
      ),
    ).toBe(false)
  })

  it("doesn't count what the read leaves out", () => {
    expect(
      showsMoreThan(
        element(
          '<div data-bk-uuid="a"><h2>A title</h2>' +
            '<div data-bk-uuid="b"><p>Another paragraph.</p></div>' +
            '<p hidden>Hidden.</p><span aria-hidden="true">Decoration</span>' +
            '<svg><text>Drawn</text></svg>' +
            '<div role="img" aria-label="A chart"><span>Legend</span></div>' +
            '<style>.a { color: red }</style></div>',
        ),
        [plain('A title')],
      ),
    ).toBe(false)
  })

  // A plain text is no markup: its angle brackets are its characters.
  it('reads a plain text as it is', () => {
    expect(
      showsMoreThan(element('<h2 data-bk-uuid="a">If a &lt;b&gt; c</h2>'), [
        plain('If a <b> c'),
      ]),
    ).toBe(false)
  })

  it('is true for a text that the page shows with other words', () => {
    expect(
      showsMoreThan(element('<h2 data-bk-uuid="a">Alpha Fussweg</h2>'), [
        plain('Alpha Fußweg'),
      ]),
    ).toBe(true)
  })
})
