import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import {
  discardEditable,
  editableElement,
  editableFrame,
  editableOverlay,
  openEditableField,
  saveByClickAway,
  setFrameValue,
} from '../../support/editable'
import { countMutations, nextMutation } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import {
  editorPath,
  openEditor,
  waitForEditorReady,
} from '../../support/session'
import { undo } from '../../support/toolbar'

const TEXT = seedUuid('paragraph', 'editables-text')

// Each has the 15 words that the English analyzer needs for a score: one that
// it finds easy, one that it finds hard.
const EASY =
  'The town hall is open every day. You can come in and ask us for help. We are glad to see you.'
const HARD =
  'The municipal administration subsequently determined that the comprehensive implementation of the aforementioned infrastructural modernisation necessitates considerable supplementary appropriations, notwithstanding previously communicated budgetary limitations.'

/** The field's paragraphs that are marked with their readability. */
function chunks(page: Page): Locator {
  return page.locator('[data-test="editable-readability-chunk"]')
}

/** How easy the marked paragraphs are to read. */
function bands(page: Page): Promise<(string | null)[]> {
  return chunks(page).evaluateAll((marks) =>
    marks.map((mark) => mark.getAttribute('data-test-band')),
  )
}

/** Whether each mark lies on the paragraph of its position. */
async function marksLieOnParagraphs(page: Page): Promise<boolean> {
  const marks = await chunks(page).all()
  const paragraphs = await editableElement(page, TEXT, 'field_text')
    .locator('p')
    .all()
  for (const [i, mark] of marks.entries()) {
    const a = await mark.boundingBox()
    const b = await paragraphs[i]!.boundingBox()
    if (
      !a ||
      !b ||
      Math.abs(a.y - b.y) > 2 ||
      Math.abs(a.height - b.height) > 2
    )
      return false
  }
  return marks.length === paragraphs.length
}

/**
 * A rich text on the page "Editable fields" (content/nodes/editables.yml):
 * each paragraph is marked with how easy it is to read, also as it changes.
 */
describe('Editable field — the paragraphs of a rich text', async () => {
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

  test('each is marked with its readability while it is edited', async () => {
    await openEditableField(page, 'field_text', TEXT)
    await editableFrame(page)
    await setFrameValue(page, `<p>${EASY}</p><p>${HARD}</p>`)
    // The page shows the text once Drupal has formatted it. The marks are of
    // the paragraphs that the page has when the text changes: the next change
    // marks both.
    await expect
      .poll(() =>
        editableElement(page, TEXT, 'field_text').locator('p').count(),
      )
      .toBe(2)
    await setFrameValue(page, `<p>${EASY}</p><p>${HARD} Indeed.</p>`)
    await expect.poll(() => bands(page)).toEqual(['easy', 'hard'])
    await expect.poll(() => marksLieOnParagraphs(page)).toBe(true)

    await discardEditable(page)
    await editableOverlay(page).waitFor({ state: 'detached' })
    expect(await chunks(page).count()).toBe(0)
  })
})

/**
 * A backend can let a rich text be edited without a frame, as `markup`: right
 * in the overlay. Drupal always answers with a frame, so the configuration of
 * the text's field is changed on its way to the editor.
 *
 * Page lifecycle: one editor page, opened again once the route is in place.
 * Each test leaves the text as it was.
 */
describe('Editable field — markup without a frame', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  /** The editor of the text, in the overlay. */
  const editor = () => page.locator('[data-test="editable-contenteditable"]')
  const shown = () => editableElement(page, TEXT, 'field_text').innerHTML()

  beforeAll(async () => {
    resetSandbox(sandbox)
    const path = editorPath('/en/editable-fields', 'editables')
    page = await openEditor(sandbox, 'Anna Keller', path)
    await page.route(
      (url) => url.pathname === '/api/graphql_middleware/query/pbConfig',
      async (route) => {
        const response = await route.fetch()
        const json = await response.json()
        for (const field of json.data.editableFieldConfig) {
          if (field.entityBundle === 'text' && field.name === 'field_text') {
            field.type = 'markup'
          }
        }
        await route.fulfill({ response, json })
      },
    )
    await page.reload()
    await waitForEditorReady(page)
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    if (await editableOverlay(page).isVisible()) {
      await saveByClickAway(page)
      await editableOverlay(page).waitFor({ state: 'detached' })
    }
  })

  test("what's typed shows on the page, and is gone once discarded", async () => {
    const before = await shown()
    const saves = countMutations(page, 'pbUpdateFieldValue')
    await openEditableField(page, 'field_text', TEXT)
    await editor().waitFor({ state: 'visible' })
    expect((await editor().innerHTML()).trim()).toBe('<p>A rich text.</p>')

    await editor().locator('p').fill('Typed here')
    await expect.poll(shown).toContain('Typed here')
    await discardEditable(page)
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(shown).toBe(before)
    expect(saves()).toBe(0)
  })

  test('its paragraphs are marked with their readability as they change', async () => {
    await openEditableField(page, 'field_text', TEXT)
    await editor().waitFor({ state: 'visible' })
    const type = (html: string) =>
      editor().evaluate((el, html) => {
        el.innerHTML = html
        el.dispatchEvent(new InputEvent('input', { bubbles: true }))
      }, html)
    await type(`<p>${EASY}</p><p>${HARD}</p>`)
    await expect.poll(() => bands(page)).toEqual(['easy', 'hard'])
    await expect.poll(() => marksLieOnParagraphs(page)).toBe(true)
    await type(`<p>${HARD}</p><p>${EASY}</p>`)
    await expect.poll(() => bands(page)).toEqual(['hard', 'easy'])
    await expect.poll(() => marksLieOnParagraphs(page)).toBe(true)
    await discardEditable(page)
  })

  test('Escape closes it and stores the text, an undo brings it back', async () => {
    const before = await shown()
    await openEditableField(page, 'field_text', TEXT)
    await editor().click()
    await page.keyboard.press('Control+A')
    await page.keyboard.type('Stored with Escape')
    await expect.poll(shown).toContain('Stored with Escape')
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.keyboard.press('Escape')
    const variables = await stored
    expect(variables).toMatchObject({ uuid: TEXT, fieldName: 'field_text' })
    expect(variables.value).toContain('Stored with Escape')
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(shown).toContain('Stored with Escape')

    const undone = nextMutation(page, 'pbSetHistoryIndex')
    await undo(page)
    await undone
    await expect.poll(shown).toBe(before)
  })
})
