// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { toMarkdown } from './markdown'

describe('the page as Markdown', () => {
  it('keeps headings, lists and links', async () => {
    expect(
      await toMarkdown(
        '<h2>A section</h2><p>A <a href="/en/blocks">link</a>.</p>' +
          '<ul><li>One</li><li>Two</li></ul>',
      ),
    ).toBe('## A section\n\nA [link](/en/blocks).\n\n-   One\n-   Two')
  })
})

// An image's file says nothing, and a page has many: turndown's own rule
// gave `![alt](address)`, and an image in a <picture> was left out with its
// alt text.
describe('an image', () => {
  it('is its alt text, without the address of its file', async () => {
    expect(
      await toMarkdown(
        '<figure><img src="/files/styles/large/lake.jpg?itok=abc" alt="The lake, under a clear sky">' +
          '<figcaption>At dawn</figcaption></figure>',
      ),
    ).toBe('(image: The lake, under a clear sky)\n\nAt dawn')
  })

  it('in a <picture> is there too', async () => {
    expect(
      await toMarkdown(
        '<p>Before.</p><picture><source srcset="/lake.webp" type="image/webp">' +
          '<img src="/lake.jpg" alt="The lake"></picture><p>After.</p>',
      ),
    ).toBe('Before.\n\n(image: The lake)\n\nAfter.')
  })

  it('without an alt text says so', async () => {
    expect(
      await toMarkdown('<img src="/hills.jpg"><img src="/x.jpg" alt="">'),
    ).toBe('(image without alt text)\n\n(image without alt text)')
  })
})

// What a site marks as an image is one: a chart is a <div role="img"> with a
// label around its drawing. A screen reader gets the label and nothing of
// what is inside (WAI-ARIA: the role's children are presentational).
describe('an element with the role of an image', () => {
  it('is its label, without what is inside it', async () => {
    expect(
      await toMarkdown(
        '<figure><figcaption>Main language</figcaption>' +
          '<div role="img" aria-label="Main language. Share: German 58 %, French 34 %.">' +
          '<div><svg><text>58.0%</text><text>34.0%</text><text>German</text><text>French</text></svg></div>' +
          '</div></figure><ol><li>In percent.</li></ol>',
      ),
    ).toBe(
      'Main language\n\n(image: Main language. Share: German 58 %, French 34 %.)\n\n1.  In percent.',
    )
  })

  it('without a label says so', async () => {
    expect(await toMarkdown('<p>Before.</p><span role="img">★★★</span>')).toBe(
      'Before.\n\n(image without alt text)',
    )
  })

  it('without anything inside it has its label too', async () => {
    expect(
      await toMarkdown(
        '<p>Closed <i class="icon" role="img" aria-label="Warning"></i></p>',
      ),
    ).toBe('Closed\n\n(image: Warning)')
  })

  it('that is a drawing is its label', async () => {
    expect(
      await toMarkdown(
        '<svg role="img" aria-label="The town\'s coat of arms"><text>B</text></svg>',
      ),
    ).toBe("(image: The town's coat of arms)")
  })
})

// The filter compared an element's name with "SVG": in an HTML document an
// svg's name is "svg", so the texts of every drawing stayed.
describe('a drawing', () => {
  it('is left out with its texts', async () => {
    expect(
      await toMarkdown(
        '<p>Before.</p><svg><title>A chart</title><text>0</text><text>100</text>' +
          '<text>2016</text></svg><p>After.</p>',
      ),
    ).toBe('Before.\n\nAfter.')
  })
})

describe('a table', () => {
  it('with a header row is a Markdown table', async () => {
    expect(
      await toMarkdown(
        '<h2>Opening hours</h2>' +
          '<table><thead><tr><th>Season</th><th>Daily</th></tr></thead>' +
          '<tbody><tr><td>May</td><td>10 to 19</td></tr>' +
          '<tr><td>June</td><td>9 to 20</td></tr></tbody></table>' +
          '<p>After.</p>',
      ),
    ).toBe(
      [
        '## Opening hours',
        '',
        '| Season | Daily |',
        '| --- | --- |',
        '| May | 10 to 19 |',
        '| June | 9 to 20 |',
        '',
        'After.',
      ].join('\n'),
    )
  })

  it('whose first row has only header cells is one too', async () => {
    expect(
      await toMarkdown(
        '<table><tbody><tr><th>Season</th><th>Daily</th></tr>' +
          '<tr><td>May</td><td>10 to 19</td></tr></tbody></table>',
      ),
    ).toBe('| Season | Daily |\n| --- | --- |\n| May | 10 to 19 |')
  })

  // What a Markdown table can't say: that no row is a header.
  it('without a header row stays HTML, so that it shows', async () => {
    expect(
      await toMarkdown(
        '<p>Before.</p>' +
          '<table class="prices"><tbody>' +
          '<tr><td class="first">Admission</td><td>Single</td><td>Season</td></tr>' +
          '<tr><td>Adults</td><td>Fr. 7</td><td>Fr. 90</td></tr>' +
          '</tbody></table>',
      ),
    ).toBe(
      [
        'Before.',
        '',
        '<table>',
        '<tr><td>Admission</td><td>Single</td><td>Season</td></tr>',
        '<tr><td>Adults</td><td>Fr. 7</td><td>Fr. 90</td></tr>',
        '</table>',
      ].join('\n'),
    )
  })

  it('with a header cell a row stays HTML', async () => {
    expect(
      await toMarkdown(
        '<table><tr><th scope="row">Monday</th><td>9 to 12</td></tr>' +
          '<tr><th scope="row">Tuesday</th><td>Closed</td></tr></table>',
      ),
    ).toBe(
      [
        '<table>',
        '<tr><th scope="row">Monday</th><td>9 to 12</td></tr>',
        '<tr><th scope="row">Tuesday</th><td>Closed</td></tr>',
        '</table>',
      ].join('\n'),
    )
  })

  it('with a cell over several columns stays HTML', async () => {
    expect(
      await toMarkdown(
        '<table><thead><tr><th>Season</th><th>Daily</th></tr></thead>' +
          '<tbody><tr><td colspan="2">Closed in winter</td></tr></tbody></table>',
      ),
    ).toBe(
      [
        '<table>',
        '<tr><th>Season</th><th>Daily</th></tr>',
        '<tr><td colspan="2">Closed in winter</td></tr>',
        '</table>',
      ].join('\n'),
    )
  })

  it("has a cell's link and emphasis, on one line", async () => {
    expect(
      await toMarkdown(
        '<table><thead><tr><th>What</th><th>Where</th></tr></thead><tbody>' +
          '<tr><td><p>One</p><p>Two</p></td>' +
          '<td><a href="/en/blocks">The page</a> or <strong>here</strong></td></tr>' +
          '<tr><td>A | B</td><td></td></tr>' +
          '</tbody></table>',
      ),
    ).toBe(
      [
        '| What | Where |',
        '| --- | --- |',
        '| One Two | [The page](/en/blocks) or **here** |',
        '| A \\| B |  |',
      ].join('\n'),
    )
  })

  it('has its caption', async () => {
    expect(
      await toMarkdown(
        '<table><caption>Prices of 2026</caption>' +
          '<thead><tr><th>Who</th><th>Single</th></tr></thead>' +
          '<tbody><tr><td>Adults</td><td>Fr. 7</td></tr></tbody></table>',
      ),
    ).toBe(
      [
        'Prices of 2026',
        '',
        '| Who | Single |',
        '| --- | --- |',
        '| Adults | Fr. 7 |',
      ].join('\n'),
    )
    expect(
      await toMarkdown(
        '<table><caption>Prices of 2026</caption>' +
          '<tr><td>Adults</td><td>Fr. 7</td></tr></table>',
      ),
    ).toBe(
      [
        '<table>',
        '<caption>Prices of 2026</caption>',
        '<tr><td>Adults</td><td>Fr. 7</td></tr>',
        '</table>',
      ].join('\n'),
    )
  })

  it('without a row is nothing', async () => {
    expect(await toMarkdown('<p>Before.</p><table></table><p>After.</p>')).toBe(
      'Before.\n\nAfter.',
    )
  })
})
