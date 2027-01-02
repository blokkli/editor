import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { runAgentTool } from '../../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../../support/session'

// The page "Reading" (content/nodes/reading.yml): a title and a lead, then a
// title, a text and a teaser of the page "Blocks".
const READING_TEXT = seedUuid('paragraph', 'reading-text')
const TEASER = seedUuid('paragraph', 'reading-teaser')

// The page "Pager" (content/nodes/pager.yml): galleries as sliders. The
// editor shows one image of a gallery, and renders the other ones out of
// sight. The second image's media has no alt text.
const GALLERY = seedUuid('paragraph', 'pager-gallery')
const SHOWN_IMAGE = seedUuid('paragraph', 'pager-image-1')
const OTHER_IMAGE = seedUuid('paragraph', 'pager-image-2')

// The page "Story" (content/nodes/story.yml): a story per layout, whose field
// renders the section it shows itself. The split story renders the other
// sections out of sight; the tabs story has no place for a picture without a
// caption.
const SPLIT_STORY = seedUuid('paragraph', 'story-split')
const STORY_ACCORDION = seedUuid('paragraph', 'story-accordion')
const STORY_ACCORDION_TEXT = seedUuid('paragraph', 'story-accordion-text')
const STORY_ACCORDION_GALLERY = seedUuid('paragraph', 'story-accordion-gallery')
const STORY_IMAGE = seedUuid('paragraph', 'story-image')
const TABS_STORY = seedUuid('paragraph', 'story-tabs')
const TABS_IMAGE = seedUuid('paragraph', 'story-tabs-image')
const TABS_UNCAPTIONED = seedUuid('paragraph', 'story-tabs-uncaptioned')

// The page "Market day" (content/nodes/scheduled-text.yml): its first text is
// unpublished in English.
const UNPUBLISHED = seedUuid('paragraph', 'scheduled-in-english')
const PUBLISHED = seedUuid('paragraph', 'published-everywhere')

// The page "Data sources" (content/nodes/data-sources.yml): a bar chart of the
// population by year. The site labels a chart for screen readers.
const CHART = seedUuid('paragraph', 'data-sources-population')

// The page "Teasers" (content/nodes/teasers.yml): a teaser list without a
// title of its own. A visitor reads its source's title, the editor shows that
// as a placeholder in the empty heading.
const TEASER_LIST = seedUuid('paragraph', 'teasers-events')

// The page "Field access" (content/nodes/field-access.yml): a link list with
// a link in the aside, and columns with a title and a text in the main field.
const ASIDE_TITLE = seedUuid('paragraph', 'field-access-aside-title')
const LINK_LIST = seedUuid('paragraph', 'field-access-aside-links')
const LINK = seedUuid('paragraph', 'field-access-aside-link')
const COLUMNS = seedUuid('paragraph', 'field-access-columns')
const LEFT = seedUuid('paragraph', 'field-access-left')
const RIGHT = seedUuid('paragraph', 'field-access-right')
const WIDGET = seedUuid('paragraph', 'field-access-widget')

/**
 * Regression test for the agent's `get_all_page_content` tool — and the shared
 * `readBlockContentFields` helper underneath it.
 *
 * The helper used to discover editable fields by walking `directive.getEditablesForBlock`,
 * which only finds fields that registered themselves via the runtime
 * `v-blokkli-editable` directive. Fields without the directive were silently
 * dropped — so the LLM saw an empty `text` for any block that renders its
 * fields without an inline editable surface.
 *
 * The teaser of the page "Reading" (content/nodes/reading.yml) is the fixture:
 * it renders its `field_title` and `field_lead` without the directive (they're
 * only mapped to props, which registers no editable). Discovery goes through
 * `editableFieldConfig`, and Drupal provides the raw values, so both must reach
 * the tool.
 */
describe('agent: get_all_page_content', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  /** The page "Field access": paragraphs in two fields, and in containers. */
  let nested: Page
  /** The page "Pager": a gallery that shows one of its images. */
  let pager: Page
  /** The page "Market day": a text that visitors don't see. */
  let scheduled: Page
  /** The page "Data sources": charts. */
  let charts: Page
  /** The page "Teasers": a teaser list with its source's title. */
  let teasers: Page
  /** The page "Story": stories that show one of their sections. */
  let story: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[page, nested, pager, scheduled, charts, teasers, story] =
      await Promise.all([
        openEditor(
          sandbox,
          'Anna Keller',
          editorPath('/en/reading', 'reading'),
        ),
        openEditor(
          sandbox,
          'Anna Keller',
          editorPath('/en/field-access', 'field-access'),
        ),
        openEditor(sandbox, 'Anna Keller', editorPath('/en/pager', 'pager')),
        openEditor(
          sandbox,
          'Anna Keller',
          editorPath('/en/market-day', 'scheduled-text'),
        ),
        openEditor(
          sandbox,
          'Anna Keller',
          editorPath('/en/data-sources', 'data-sources'),
        ),
        openEditor(
          sandbox,
          'Anna Keller',
          editorPath('/en/teasers', 'teasers'),
        ),
        openEditor(sandbox, 'Anna Keller', editorPath('/en/story', 'story')),
      ])
    // The test-cases sidebar registers `runAgentTool` on `window.__BLOKKLI__.test`
    // only once its pane mounts.
    await Promise.all(
      [page, nested, pager, scheduled, charts, teasers, story].map((opened) =>
        openSidebar(opened, 'test-cases'),
      ),
    )
  })

  afterAll(async () => {
    await Promise.all(
      [page, nested, pager, scheduled, charts, teasers, story].map((opened) =>
        opened.close(),
      ),
    )
  })

  test('surfaces fields that are rendered without a directive', async () => {
    const result = await runAgentTool(page, 'get_all_page_content', {})
    const entry = result.content.field_paragraphs?.find(
      (b) => b.uuid === TEASER,
    )
    expect(entry, 'teaser should appear in get_all_page_content').toBeDefined()
    expect(entry!.bundle).toBe('teaser')

    expect(entry!.text).toContain('A teaser')
    expect(entry!.text).toContain('The lead of the teaser.')
  })

  // A container without a text of its own (the columns) used to be left out,
  // and its paragraphs came as if they were the page's: nothing said that an
  // image was already in a gallery, or which of the page's fields a paragraph
  // was in.
  test('has every paragraph where it is: by field, and in its container', async () => {
    const result = await runAgentTool(nested, 'get_all_page_content', {})

    expect(Object.keys(result.content).toSorted()).toEqual([
      'field_aside',
      'field_paragraphs',
    ])
    expect(result.content.field_aside).toEqual([
      { uuid: ASIDE_TITLE, bundle: 'title', text: 'A title in the aside' },
      {
        uuid: LINK_LIST,
        bundle: 'link_list',
        children: {
          field_paragraphs: [
            expect.objectContaining({
              uuid: LINK,
              bundle: 'link',
              text: 'A link in the aside',
            }),
          ],
        },
      },
    ])

    const [columns, widget] = result.content.field_paragraphs!
    // No text, so none is named: only what the columns hold.
    expect(columns).toEqual({
      uuid: COLUMNS,
      bundle: 'columns',
      children: {
        field_left: [
          { uuid: LEFT, bundle: 'title', text: 'A title on the left' },
        ],
        field_right: [
          { uuid: RIGHT, bundle: 'text', text: '<p>A text on the right.</p>' },
        ],
      },
    })
    expect(widget).toMatchObject({ uuid: WIDGET, bundle: 'widget' })
    expect(widget!.text).toContain('A locked title')
    expect(widget!.children).toBeUndefined()
    expect(result.content.field_paragraphs).toHaveLength(2)
  })

  // The read had a paragraph's own text only: a teaser was its type and a
  // UUID, and what the page says took a second read of the rendered page,
  // which had no UUIDs (`get_page_text`, removed).
  test('has what a paragraph with a reference shows, and the page outside its paragraphs', async () => {
    const result = await runAgentTool(page, 'get_all_page_content', {})

    // What the page's own template shows, without its paragraphs.
    expect(result.page).toEqual({
      rendered: '# Reading\n\nThe lead of the page.',
    })

    const text = result.content.field_paragraphs?.find(
      (b) => b.uuid === READING_TEXT,
    )
    // A text has its stored value, and nothing rendered to mistake for it.
    expect(text).toEqual({
      uuid: READING_TEXT,
      bundle: 'text',
      text: '<p>A paragraph of text.</p>',
    })

    const teaser = result.content.field_paragraphs?.find(
      (b) => b.uuid === TEASER,
    )
    expect(teaser!.rendered).toMatchInlineSnapshot(`
      "[

      ### A teaser

      The lead of the teaser.

      ](/en/blocks)"
    `)
  })

  // A gallery as a slider shows one image while editing. The other ones had no
  // `rendered`: the read then missed an image without an alt text whenever the
  // gallery showed another one.
  test('has what a paragraph shows that the editor shows another one of', async () => {
    const result = await runAgentTool(pager, 'get_all_page_content', {})
    const gallery = result.content.field_paragraphs?.find(
      (b) => b.uuid === GALLERY,
    )
    const images = gallery!.children!.field_paragraphs!
    const shown = images.find((b) => b.uuid === SHOWN_IMAGE)
    const other = images.find((b) => b.uuid === OTHER_IMAGE)

    // An image is its alt text, without the address of its file.
    expect(shown!.rendered).toBe('(image: The lake, under a clear sky)')
    expect(shown!.notRendered).toBeUndefined()

    // The editor renders it out of sight, as on the site. The band's page for
    // it ("Image", "2") is no part of the page.
    expect(other).toEqual({
      uuid: OTHER_IMAGE,
      bundle: 'image',
      referenceFields: ['field_media'],
      rendered: '(image without alt text)',
    })
    // Nor is any of it what the gallery shows itself: nothing.
    expect(gallery!.rendered).toBeUndefined()
  })

  test('has what a section shows that its story renders out of sight', async () => {
    const result = await runAgentTool(story, 'get_all_page_content', {})
    const sections = result.content.field_paragraphs!.find(
      (b) => b.uuid === SPLIT_STORY,
    )!.children!.field_paragraphs!

    // The story's own markup of the section: its picture beside its caption.
    expect(sections.find((b) => b.uuid === STORY_IMAGE)).toEqual({
      uuid: STORY_IMAGE,
      bundle: 'image',
      text: 'The caption',
      referenceFields: ['field_media'],
      rendered: '(image without alt text)\n\nThe caption',
    })

    // The paragraphs inside a section out of sight are rendered with it.
    const accordion = sections.find((b) => b.uuid === STORY_ACCORDION)!
    expect(accordion.notRendered).toBeUndefined()
    const inside = accordion.children!.field_paragraphs!
    expect(inside.find((b) => b.uuid === STORY_ACCORDION_TEXT)).toEqual({
      uuid: STORY_ACCORDION_TEXT,
      bundle: 'text',
      text: '<p>Inside the accordion.</p>',
    })
    // A gallery as a slider renders its slides itself, not as paragraphs: they
    // are what the gallery shows.
    const gallery = inside.find((b) => b.uuid === STORY_ACCORDION_GALLERY)!
    expect(gallery.rendered).toBe(
      '(image: The lake, under a clear sky)\n\n(image without alt text)',
    )
    expect(
      gallery.children!.field_paragraphs!.map((b) => b.notRendered),
    ).toEqual([true, true])
  })

  test('says which paragraph nothing renders at the moment', async () => {
    const result = await runAgentTool(story, 'get_all_page_content', {})
    const sections = result.content.field_paragraphs!.find(
      (b) => b.uuid === TABS_STORY,
    )!.children!.field_paragraphs!

    // The tabs story renders every section with a tab.
    expect(
      sections.find((b) => b.uuid === TABS_IMAGE)!.notRendered,
    ).toBeUndefined()
    // A picture without a caption has none: the story renders it only while
    // the editor shows it.
    expect(sections.find((b) => b.uuid === TABS_UNCAPTIONED)).toEqual({
      uuid: TABS_UNCAPTIONED,
      bundle: 'image',
      referenceFields: ['field_media'],
      notRendered: true,
    })
  })

  test('says which paragraph visitors do not see', async () => {
    const result = await runAgentTool(scheduled, 'get_all_page_content', {})
    const paragraphs = result.content.field_paragraphs!

    expect(paragraphs.find((b) => b.uuid === UNPUBLISHED)).toEqual({
      uuid: UNPUBLISHED,
      bundle: 'text',
      text: '<p>The market opens at eight.</p>',
      hidden: true,
    })
    expect(paragraphs.find((b) => b.uuid === PUBLISHED)!.hidden).toBeUndefined()
  })

  // A chart is an element with the role of an image around its drawing. The
  // read had the drawing's texts, run together: for a bar chart its axis, its
  // years and its legend, and no value.
  test('has a chart as its label, which has its values', async () => {
    // A chart renders in the browser only, once its data has loaded.
    const rendered = async () => {
      const result = await runAgentTool(charts, 'get_all_page_content', {})
      return (
        result.content.field_paragraphs?.find((b) => b.uuid === CHART)
          ?.rendered ?? ''
      )
    }
    await expect.poll(rendered).toContain('(image: ')

    const shows = await rendered()
    // The caption, then the label: the title and each series with its values.
    expect(shows).toMatch(
      /^Population by nationality\n\n\(image: Population by nationality\. .+: 2016 \S+, 2017 \S+, /,
    )
    // Nothing of the drawing.
    expect(shows).not.toContain('20162017')
  })

  // The heading's element has no text while editing, and its name says what a
  // visitor reads there (the component sets it for the editor's checks too).
  test('has a heading without a text as its name', async () => {
    const result = await runAgentTool(teasers, 'get_all_page_content', {})
    const list = result.content.field_paragraphs?.find(
      (b) => b.uuid === TEASER_LIST,
    )

    // No title of its own, so no text: the heading is what the list shows.
    expect(list!.text).toBeUndefined()
    expect(list!.rendered).toMatch(/^## Events\n/)
  })

  // A teaser list's content comes from an option. With a title of its own it
  // was that title only: a paragraph with a text and no reference had nothing
  // rendered. After the test above, on its page: it gives the list a title.
  test('has what a paragraph shows beyond a text of its own', async () => {
    await teasers.evaluate((uuid) => {
      const app = window.__BLOKKLI__!.app!
      return app.state.mutateWithLoadingState(() =>
        app.adapter.updateFieldValue!({
          uuid,
          fieldName: 'field_title',
          fieldValue: 'Coming up',
        }),
      )
    }, TEASER_LIST)

    const list = async () => {
      const result = await runAgentTool(teasers, 'get_all_page_content', {})
      return result.content.field_paragraphs?.find(
        (b) => b.uuid === TEASER_LIST,
      )
    }
    await expect.poll(async () => (await list())?.text).toBe('Coming up')

    // The title is the list's heading now, and the list is still there.
    expect((await list())!.rendered).toMatch(
      /^## Coming up\n\n\[All events\]\(\/en\/events\)/,
    )
  })

  // Last on its page: it changes the view.
  test('in the structure view, has no rendered text and says why', async () => {
    await withApp(page, (app) => {
      app.ui.isProxyMode.value = true
    })
    try {
      const result = await runAgentTool(page, 'get_all_page_content', {})
      const teaser = result.content.field_paragraphs?.find(
        (b) => b.uuid === TEASER,
      )

      // Every paragraph's element is its proxy there: not what it shows.
      expect(teaser!.rendered).toBeUndefined()
      expect(teaser!.text).toContain('A teaser')
      expect(result.page).toBeUndefined()
      expect(result.note).toContain('structure view')
    } finally {
      await withApp(page, (app) => {
        app.ui.isProxyMode.value = false
      })
    }
  })
})
