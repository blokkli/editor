// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { AnalyzerContext } from './helpers/Context'
import type { AnalyzeResult } from './types'
import headingStructureAnalyzer from './headingStructure'

const PREFIX = 'blokkli:heading-structure:'

/** What the check reports of a page with this markup. */
async function check(html: string) {
  const root = document.createElement('div')
  root.innerHTML = html
  const context = {
    providerRootElement: root,
    $t: (_key: string, text: string) => text,
  } as unknown as AnalyzerContext
  const results = (await headingStructureAnalyzer().run(
    context,
  )) as AnalyzeResult[]
  const skipped = results.find((v) => v.id === PREFIX + 'skipped-levels')
  const nodes = skipped
    ? Array.isArray(skipped.nodes)
      ? skipped.nodes
      : [skipped.nodes]
    : []
  return {
    ids: results.map((v) => v.id.slice(PREFIX.length)).sort(),
    skipped: nodes.map((node) => node.description),
    description: skipped?.description,
  }
}

/** The page's title: a field of the page. */
const TITLE = '<h1 data-blokkli-editable-field="title">The page</h1>'

/** A paragraph. */
const paragraph = (html: string) => `<div data-bk-uuid="p">${html}</div>`

/** A list that the site's template renders, with a heading per item. */
const LIST = '<ul><li><h3>An event</h3></li><li><h3>Another</h3></li></ul>'

// No source asks for an H2 on every page: headings are for the sections of a
// page that has sections. The finding followed the page type's template: a
// type whose template has an H2 never got it.
describe('a page without an H2', () => {
  it('is correct with its title alone', async () => {
    expect((await check(TITLE)).ids).toEqual(['valid'])
  })

  it('is correct with a text and no heading', async () => {
    const page = await check(TITLE + paragraph('<p>A short text.</p>'))
    expect(page.ids).toEqual(['valid'])
  })
})

// A finding is reported where the content decides it, as axe's are
// (helpers/place.ts): a heading of the site's template keeps its level
// whatever the content is.
describe('a heading that skips a level', () => {
  it('is reported in a paragraph', async () => {
    const page = await check(TITLE + paragraph('<h3>A teaser</h3>'))
    expect(page.ids).toEqual(['skipped-levels'])
    expect(page.skipped).toEqual(['H1 → H3: "A teaser"'])
  })

  it('is reported in markup that is content', async () => {
    const page = await check(
      TITLE + '<div class="bk-analyze-full"><h4>A hero</h4></div>',
    )
    expect(page.skipped).toEqual(['H1 → H4: "A hero"'])
  })

  it("isn't reported when it is the template's", async () => {
    const page = await check(TITLE + LIST)
    // No finding, and the structure isn't called correct either.
    expect(page.ids).toEqual([])
  })

  it("isn't reported when the template's is the page's first", async () => {
    expect((await check(LIST)).ids).toEqual(['missing-h1'])
  })

  it("is counted without the template's", async () => {
    const page = await check(TITLE + LIST + paragraph('<h5>Deep</h5>'))
    expect(page.skipped).toEqual(['H3 → H5: "Deep"'])
    expect(page.description).toMatch(/^One heading skips a level\./)
  })
})

describe("a heading of the template's", () => {
  it('counts for the order of the headings after it', async () => {
    // Without the template's H2, the paragraph's H3 would skip a level.
    const page = await check(
      TITLE + '<h2>Contact</h2>' + paragraph('<h3>Opening hours</h3>'),
    )
    expect(page.ids).toEqual(['valid'])
  })

  it('is what a heading of the content below it is compared with', async () => {
    const page = await check(
      TITLE + '<h2>In this section</h2>' + paragraph('<h4>Deep</h4>'),
    )
    expect(page.skipped).toEqual(['H2 → H4: "Deep"'])
  })
})
