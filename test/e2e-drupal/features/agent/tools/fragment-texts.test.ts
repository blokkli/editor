import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { BatchRewriteResult } from '../../../../../src/modules/agent/runtime/app/tools/update_text_fields/index'
import { runAgentTool, runComponentTool } from '../../../support/agent'
import { applyDiff } from '../../../support/diff'
import { fragmentText } from '../../../support/fragments'
import { nextMutation } from '../../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import { openSidebar } from '../../../support/sidebar'
import { editorPath, openEditor } from '../../../support/session'
import { switchLanguage } from '../../../support/translations'

const FRAGMENT = seedUuid('paragraph', 'fragment-texts')

/**
 * The fields get_content_fields gives for the fragment: its texts by key, any
 * other by its name.
 */
async function contentFields(page: Page) {
  const result = await runAgentTool(page, 'get_content_fields', {
    uuids: [FRAGMENT],
    includeNested: false,
  })
  const prefix = fragmentText('')
  return Object.fromEntries(
    Object.entries(result[FRAGMENT] ?? {}).map(([name, field]) => [
      name.startsWith(prefix) ? name.slice(prefix.length) : name,
      field,
    ]),
  )
}

/**
 * The agent reads and writes a fragment's texts
 * (content/nodes/fragment-texts.yml, the test fragment `texts_test`): each
 * with its label, the defaults marked as such. Its title, intro and heading are
 * stored in English, "removed" is a text the fragment no longer has.
 *
 * Page lifecycle: one editor page with the `test-cases` sidebar open. The
 * agent writes the text `label`; the last test switches to German.
 */
describe('agent: the texts of a fragment', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/fragment-texts', 'fragment-texts'),
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  test('get_content_fields gives every text with its label, the defaults marked', async () => {
    const fields = await contentFields(page)
    // In the definition's order, without the text it no longer has. Its name
    // isn't for editors.
    expect(Object.keys(fields)).toEqual([
      'title',
      'subtitle',
      'note',
      'label',
      'intro',
      'heading',
      'closing',
    ])
    expect(fields.title).toMatchObject({
      type: 'plain',
      label: 'Title',
      currentValue: 'A stored title',
      required: false,
    })
    expect(fields.title).not.toHaveProperty('isDefault')
    expect(fields.subtitle).toMatchObject({
      label: 'Subtitle',
      currentValue: 'The default subtitle',
      isDefault: true,
    })
    expect(fields.label).toMatchObject({
      label: 'Name for screen readers',
      currentValue: 'Texts',
      isDefault: true,
    })
    // Stored, not as the page renders it (the site's filter adds a target).
    expect(fields.intro).toMatchObject({
      type: 'markup',
      currentValue: '<p>A <a href="https://example.com">stored</a> intro</p>',
    })
    expect(fields.heading).toMatchObject({
      currentValue: 'A stored heading',
      required: true,
    })
  })

  test('update_text_fields changes a text without an element', async () => {
    const done = runComponentTool<BatchRewriteResult>(
      page,
      'update_text_fields',
      {
        updates: [
          { uuid: FRAGMENT, fieldName: fragmentText('label'), value: 'News' },
        ],
      },
    )
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await done).acceptedCount).toBe(1)
    expect((await stored).items).toEqual([
      { uuid: FRAGMENT, name: fragmentText('label'), value: 'News' },
    ])

    await expect
      .poll(async () => (await contentFields(page)).label)
      .toMatchObject({ currentValue: 'News' })
    expect((await contentFields(page)).label).not.toHaveProperty('isDefault')
    expect(
      await page
        .locator('[data-test="fragment-texts"]')
        .getAttribute('aria-label'),
    ).toBe('News')
  })

  // Last: it switches the page to German.
  test("in German, a text that isn't stored in German is its default", async () => {
    await switchLanguage(page, 'de')
    await openSidebar(page, 'test-cases')
    const fields = await contentFields(page)
    // Never the English text: the page shows the German default.
    expect(fields.title).toMatchObject({
      currentValue: 'Der vorgegebene Titel',
      isDefault: true,
    })
    expect(fields.label).toMatchObject({
      currentValue: 'Texts',
      isDefault: true,
    })
    // A default without German: the English one.
    expect(fields.closing).toMatchObject({
      currentValue: 'Only in English',
      isDefault: true,
    })
  })
})
