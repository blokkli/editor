import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page, Locator } from 'playwright-core'
import {
  cancelDiff,
  currentDiffRow,
  diffPanel,
  runDiffApproval,
} from './support/diff'
import { openSidebar } from './support/sidebar'
import { resetSandbox, sandboxHost, workerSandbox } from './support/sandbox'
import { editorPath, openEditor } from './support/session'

/**
 * The approval's keys decide the same change in the panel's list and on the
 * page.
 *
 * The regression this guards: the list and the page's rectangles once read
 * the changes in two orders (the one they were handed in, and the page's), so
 * Space rejected one change on the page and Enter another in the list.
 *
 * The scenario passes items in reverse visual order (`reverseOrder: true`) so
 * the two orders differ; without that, the bug would be invisible. On the page
 * "Reading" (content/nodes/reading.yml), its items are the node's title and
 * `field_lead`, and its title paragraph's `field_title`.
 */
describe('DiffApproval keyboard sync', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  /** The visually-active highlight item (the one with the thick outline). */
  function activeHighlight(): Locator {
    return page.locator(
      '[data-test="diff-approval-highlight-item"][data-test-active="true"]',
    )
  }

  /** What is decided about the current change, as each place says it. */
  async function readSelected(): Promise<{
    panel: string | null
    row: string | null
    highlight: string | null
  }> {
    return {
      panel: await diffPanel(page).getAttribute('data-test-selected'),
      row: await currentDiffRow(page).getAttribute('data-test-selected'),
      highlight: await activeHighlight().getAttribute('data-test-selected'),
    }
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/reading', 'reading'),
    )
    // The `runDiffApproval` test-cases API only registers once its sidebar pane
    // mounts (see `sandbox/frontend/blokkli/features/test-cases/index.vue`).
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  test('Space and Enter both update the list and the active highlight in sync', async () => {
    const done = runDiffApproval(page, { reverseOrder: true })
    await diffPanel(page).waitFor()
    await activeHighlight().waitFor()
    // Reversing only matters with several items: the node's title and lead,
    // and the title paragraph's title.
    await expect
      .poll(() =>
        page.locator('[data-test="diff-approval-highlight-item"]').count(),
      )
      .toBe(3)

    // The current row and the active highlight are the same change.
    expect(await currentDiffRow(page).getAttribute('data-test-key')).toBe(
      await activeHighlight().getAttribute('data-test-key'),
    )

    // Initial state: all items start accepted, so all places agree on `true`.
    expect(await readSelected()).toEqual({
      panel: 'true',
      row: 'true',
      highlight: 'true',
    })

    // Space — the bug: only the highlight flipped.
    await page.keyboard.press('Space')
    await expect
      .poll(() => diffPanel(page).getAttribute('data-test-selected'))
      .toBe('false')
    expect(await readSelected()).toEqual({
      panel: 'false',
      row: 'false',
      highlight: 'false',
    })

    // Enter — the bug: only the list flipped.
    await page.keyboard.press('Enter')
    await expect
      .poll(() => diffPanel(page).getAttribute('data-test-selected'))
      .toBe('true')
    expect(await readSelected()).toEqual({
      panel: 'true',
      row: 'true',
      highlight: 'true',
    })

    await cancelDiff(page)
    await done
  })
})
