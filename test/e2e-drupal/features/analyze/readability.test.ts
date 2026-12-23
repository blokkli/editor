import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { editableElement } from '../../support/editable'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'

const TEXT = seedUuid('paragraph', 'editables-text')

// A paragraph that the English analyzer finds easy to read, and one that it
// finds hard. Each has the 15 words that it needs for a score.
const EASY =
  'The town hall is open every day. You can come in and ask us for help. We are glad to see you.'
const HARD =
  'The municipal administration subsequently determined that the comprehensive implementation of the aforementioned infrastructural modernisation necessitates considerable supplementary appropriations, notwithstanding previously communicated budgetary limitations.'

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
 * of the text where the field shows it.
 *
 * Page lifecycle: one editor page, "Editable fields"
 * (content/nodes/editables.yml). The test changes its text.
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
      { uuid: TEXT, fieldValue: `<p>${EASY}</p><p>${HARD}</p>` },
    )
    const paragraphs = editableElement(page, TEXT, 'field_text').locator('p')
    await expect.poll(() => paragraphs.count()).toBe(2)
    await expect.poll(() => highlighted(page)).toEqual([HARD])
  })
})
