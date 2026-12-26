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
import { editorPath, openEditor } from '../../../support/session'

const TEASER = seedUuid('paragraph', 'reading-teaser')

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

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[page, nested] = await Promise.all([
      openEditor(sandbox, 'Anna Keller', editorPath('/en/reading', 'reading')),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/field-access', 'field-access'),
      ),
    ])
    // The test-cases sidebar registers `runAgentTool` on `window.__BLOKKLI__.test`
    // only once its pane mounts.
    await Promise.all([
      openSidebar(page, 'test-cases'),
      openSidebar(nested, 'test-cases'),
    ])
  })

  afterAll(async () => {
    await Promise.all([page.close(), nested.close()])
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
})
