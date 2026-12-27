// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderedText } from './index'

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
