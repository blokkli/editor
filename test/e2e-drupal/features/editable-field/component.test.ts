import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import type { BatchRewriteResult } from '../../../../src/modules/agent/runtime/app/tools/update_text_fields/index'
import { runComponentTool } from '../../support/agent'
import { doubleClick } from '../../support/blocks'
import { applyDiff, cancelDiff } from '../../support/diff'
import {
  discardEditable,
  editableFrame,
  editableOverlay,
  openEditableField,
  plaintextEditor,
  saveByClickAway,
  setFrameValue,
} from '../../support/editable'
import { fragmentText } from '../../support/fragments'
import { countMutations, nextMutation } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'
import { undo } from '../../support/toolbar'

const FRAGMENT = seedUuid('paragraph', 'editable-component')
const TITLE = fragmentText('title')
const INTRO = fragmentText('intro')

const STORED_TITLE = 'A <em>stored</em> title'
const STORED_INTRO = '<p>A <strong>stored</strong> intro</p>'

/** What `<BlokkliEditable>` rendered: its markup without Vue's comments. */
function rendered(page: Page, text: 'title' | 'intro'): Promise<string> {
  return page
    .locator(`[data-test="editable-component-${text}"]`)
    .evaluate((el, text) => {
      const source = text === 'intro' ? el.querySelector('.rich-text')! : el
      return source.innerHTML.replaceAll(/<!--.*?-->/g, '').trim()
    }, text)
}

/**
 * A field shown with `<BlokkliEditable>` renders its own markup from the value,
 * also while an editor types: here the words between $ are emphasized
 * (content/nodes/editable-component.yml, the test fragment
 * `editable_component`). With the directive, the editor writes the text into
 * the element; here it hands the value to the component.
 *
 * Page lifecycle: one editor page with the `test-cases` sidebar open. Each test
 * leaves both texts as they are stored in the fixture.
 */
describe('A field shown with <BlokkliEditable>', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/editable-component', 'editable-component'),
    )
    await openSidebar(page, 'test-cases')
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

  /** Undo the change, and wait for the fixture's text. */
  async function undoTo(text: 'title' | 'intro', markup: string) {
    const undone = nextMutation(page, 'pbSetHistoryIndex')
    await undo(page)
    await undone
    await expect.poll(() => rendered(page, text)).toBe(markup)
  }

  test('the component renders what an editor types, and the stored text once discarded', async () => {
    expect(await rendered(page, 'title')).toBe(STORED_TITLE)
    const saves = countMutations(page, 'pbUpdateFieldValue')

    await doubleClick(
      page,
      page.locator('[data-test="editable-component-title"]'),
    )
    await plaintextEditor(page).waitFor({ state: 'visible' })
    expect(await plaintextEditor(page).inputValue()).toBe('A $stored$ title')

    await plaintextEditor(page).fill('$Typed$ words')
    await expect
      .poll(() => rendered(page, 'title'))
      .toBe('<em>Typed</em> words')
    await discardEditable(page)
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(() => rendered(page, 'title')).toBe(STORED_TITLE)
    expect(saves()).toBe(0)
  })

  test('a text that an editor empties is empty on the page too', async () => {
    await openEditableField(page, TITLE, FRAGMENT)
    await plaintextEditor(page).fill('')
    await expect.poll(() => rendered(page, 'title')).toBe('')
    await discardEditable(page)
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(() => rendered(page, 'title')).toBe(STORED_TITLE)
  })

  test('Drupal stores the text, and an undo brings the previous one back', async () => {
    await openEditableField(page, TITLE, FRAGMENT)
    await plaintextEditor(page).fill('A $changed$ title')
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.keyboard.press('Enter')
    expect(await stored).toMatchObject({
      uuid: FRAGMENT,
      fieldName: TITLE,
      value: 'A $changed$ title',
    })
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect
      .poll(() => rendered(page, 'title'))
      .toBe('A <em>changed</em> title')

    await undoTo('title', STORED_TITLE)
  })

  test("a rich text shows what's in its frame, without its scripts", async () => {
    expect(await rendered(page, 'intro')).toBe(STORED_INTRO)
    await openEditableField(page, INTRO, FRAGMENT)
    await editableFrame(page)
    await setFrameValue(
      page,
      '<p>An <strong>edited</strong> intro<img src="x" onerror="window.bkRan = 1"></p>',
    )
    // A round trip to Drupal's text format, slow under load.
    await expect
      .poll(() => rendered(page, 'intro'))
      .toContain('An <strong>edited</strong> intro')
    expect(await rendered(page, 'intro')).not.toContain('onerror')

    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await saveByClickAway(page)
    expect((await stored).value).toContain('<strong>edited</strong>')
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect
      .poll(() => rendered(page, 'intro'))
      .toContain('An <strong>edited</strong> intro')

    await undoTo('intro', STORED_INTRO)
  })

  test('a proposal shows as a diff in the component, and cancelling leaves the component working', async () => {
    const done = runComponentTool<BatchRewriteResult>(
      page,
      'update_text_fields',
      {
        updates: [
          { uuid: FRAGMENT, fieldName: TITLE, value: 'A $proposed$ title' },
        ],
      },
    )
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    const title = page.locator('[data-test="editable-component-title"]')
    await expect.poll(() => title.locator('ins').count()).toBeGreaterThan(0)
    expect(await title.locator('del').count()).toBeGreaterThan(0)

    await cancelDiff(page)
    await done
    await expect.poll(() => rendered(page, 'title')).toBe(STORED_TITLE)

    // Vue still renders into the same nodes: what's typed shows.
    await openEditableField(page, TITLE, FRAGMENT)
    await plaintextEditor(page).fill('Typed $after$ it')
    await expect
      .poll(() => rendered(page, 'title'))
      .toBe('Typed <em>after</em> it')
    await discardEditable(page)
    await expect.poll(() => rendered(page, 'title')).toBe(STORED_TITLE)
  })

  test('an applied proposal is stored, and the component renders it', async () => {
    const done = runComponentTool<BatchRewriteResult>(
      page,
      'update_text_fields',
      {
        updates: [
          { uuid: FRAGMENT, fieldName: TITLE, value: 'An $applied$ title' },
        ],
      },
    )
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await stored).items).toEqual([
      { uuid: FRAGMENT, name: TITLE, value: 'An $applied$ title' },
    ])
    expect((await done).acceptedCount).toBe(1)
    await expect
      .poll(() => rendered(page, 'title'))
      .toBe('An <em>applied</em> title')

    await undoTo('title', STORED_TITLE)
  })
})
