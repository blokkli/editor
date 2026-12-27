import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { editableElement, pageEditableElement } from '../../support/editable'
import {
  EASY_TEXT,
  HARD_TEXT,
  setPageFieldValue,
} from '../../support/readability'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'

const TEXT = seedUuid('paragraph', 'editables-text')

/** The texts of the elements that the analyzer highlights as hard to read. */
function highlighted(page: Page): Promise<(string | undefined)[]> {
  return page.evaluate(() =>
    window
      .__BLOKKLI__!.app!.plugins.get('highlight')
      .filter((item) => item.id?.includes('readability'))
      .map((item) =>
        item.element instanceof HTMLElement
          ? item.element.textContent?.trim()
          : undefined,
      ),
  )
}

/**
 * The analyzer finds a text that is hard to read, and highlights the paragraph
 * of the text where the field shows it: a paragraph's field, or one of the
 * page itself.
 *
 * Page lifecycle: one editor page, "Editable fields"
 * (content/nodes/editables.yml). The tests change its text and its lead.
 */
describe('Analyze — readability', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/editable-fields', 'editables'),
    )
  })

  afterAll(async () => {
    await page.close()
  })

  test('the hard paragraph of a text is highlighted, not the easy one', async () => {
    await openSidebar(page, 'analyze')
    await page.evaluate(
      ({ uuid, fieldValue }) => {
        const app = window.__BLOKKLI__!.app!
        return app.state.mutateWithLoadingState(() =>
          app.adapter.updateFieldValue!({
            uuid,
            fieldName: 'field_text',
            fieldValue,
          }),
        )
      },
      { uuid: TEXT, fieldValue: `<p>${EASY_TEXT}</p><p>${HARD_TEXT}</p>` },
    )
    const paragraphs = editableElement(page, TEXT, 'field_text').locator('p')
    await expect.poll(() => paragraphs.count()).toBe(2)
    await expect.poll(() => highlighted(page)).toEqual([HARD_TEXT])
  })

  // The page's own fields aren't a paragraph's: their elements are found by
  // the page's entity.
  test('a hard lead of the page is highlighted', async () => {
    await openSidebar(page, 'analyze')
    await setPageFieldValue(page, 'field_lead', HARD_TEXT)

    const lead = pageEditableElement(page, 'field_lead')
    await expect.poll(() => lead.textContent()).toContain(HARD_TEXT)
    const element = await lead.elementHandle()
    await expect
      .poll(() =>
        page.evaluate(
          (element) =>
            window
              .__BLOKKLI__!.app!.plugins.get('highlight')
              .some(
                (item) =>
                  item.id?.includes('readability') && item.element === element,
              ),
          element,
        ),
      )
      .toBe(true)
  })
})
