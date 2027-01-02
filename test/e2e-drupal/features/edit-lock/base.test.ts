import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import {
  BLOCKS_EDITOR_PATH,
  editorPath,
  openEditor,
  openTab,
  waitForEditorReady,
} from '../../support/session'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'

/**
 * One editor per page and browser (`components/EditLock`,
 * `helpers/editLock`): a second tab that opens a page in the editor gets a
 * notice instead, until its user takes the editor over.
 *
 * The tabs here are tabs of one browser (`openTab`): they share the browser's
 * locks, as the pages of two `openEditor` calls don't. The tests build on each
 * other: the editor moves from the first tab to the second and back.
 */
describe('A page that is open in the editor', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let first: Page
  let second: Page

  const notice = (page: Page) => page.locator('[data-test="edit-lock-notice"]')

  const hasEditor = (page: Page) =>
    page.evaluate(() => Boolean(window.__BLOKKLI__?.app))

  /** The user comes back to the tab. */
  async function comeBackTo(page: Page): Promise<void> {
    await page.bringToFront()
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    // The browser has answered what the tab asked by then.
    await page.evaluate(() => navigator.locks.query())
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    first = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
      tabs: true,
    })
    second = await openTab(first)
  })

  afterAll(async () => {
    // The browser, with every tab that is still open.
    await first.context().close()
  })

  test('has no editor in a second tab, which says why', async () => {
    await notice(second).waitFor({ state: 'visible' })
    expect(await hasEditor(second)).toBe(false)

    // The first tab isn't disturbed.
    expect(await hasEditor(first)).toBe(true)
    expect(await notice(first).count()).toBe(0)
  })

  test("doesn't keep another page from opening", async () => {
    const library = editorPath('/en/library', 'translated')
    const other = await openTab(first, new URL(library, first.url()).href)
    await waitForEditorReady(other)
    expect(await notice(other).count()).toBe(0)
    await other.close()
  })

  test('moves to the second tab when its user edits there', async () => {
    await second.locator('[data-test="edit-lock-take"]').click()
    await waitForEditorReady(second)
    expect(await notice(second).count()).toBe(0)

    // The first tab's editor closes, and the tab says why.
    await notice(first).waitFor({ state: 'visible' })
    expect(await hasEditor(first)).toBe(false)
  })

  test('comes back to a tab once the other one is closed', async () => {
    // Not before: coming back to the tab changes nothing.
    await comeBackTo(first)
    expect(await notice(first).isVisible()).toBe(true)
    expect(await hasEditor(second)).toBe(true)

    await second.close()
    await comeBackTo(first)
    await waitForEditorReady(first)
    expect(await notice(first).count()).toBe(0)
  })

  test('can be left from the notice', async () => {
    const third = await openTab(first)
    await third.locator('[data-test="edit-lock-close"]').click()
    await third.waitForFunction(
      () => !new URL(window.location.href).searchParams.has('blokkliEditing'),
    )
    expect(new URL(third.url()).pathname).toBe('/en/blocks')
    expect(await notice(third).count()).toBe(0)
    await third.close()

    expect(await hasEditor(first)).toBe(true)
  })

  // Last: it loads the first tab's editor anew.
  test('stays with a tab that is reloaded', async () => {
    await first.reload()
    await waitForEditorReady(first)
    expect(await notice(first).count()).toBe(0)
  })
})
