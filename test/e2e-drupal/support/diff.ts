import type { Locator, Page } from 'playwright-core'

/**
 * Trigger the diff-approval test scenario (host title + lead + a card title).
 *
 * Returns a promise that resolves once the preview is applied or cancelled, so
 * tests can fire it, interact (assert markup, click apply/cancel), then await
 * the result:
 *
 * ```ts
 * const done = runDiffApproval(page)
 * // ...assert the diff markup is present...
 * await cancelDiff(page)
 * const { applied } = await done
 * ```
 */
export async function runDiffApproval(
  page: Page,
  opts?: { reverseOrder?: boolean },
): Promise<{ applied: boolean }> {
  // The `test-cases` feature registers this once its sidebar pane mounts, so
  // the test must `openSidebar(page, 'test-cases')` first. Wait for the actual
  // function (the `.test` object itself exists empty before registration).
  await page.waitForFunction(
    () => typeof window.__BLOKKLI__?.test?.runDiffApproval === 'function',
  )
  return page.evaluate(
    (opts) => window.__BLOKKLI__!.test!.runDiffApproval(opts),
    opts,
  )
}

/**
 * Show a single-field diff whose apply performs a REAL mutation (persists
 * `value` via the adapter). Resolves on apply/cancel — fire, click apply, await.
 * Omit `uuid` for a host-entity field.
 */
export async function applyFieldDiff(
  page: Page,
  fieldName: string,
  value: string,
  uuid?: string,
): Promise<{ applied: boolean }> {
  await page.waitForFunction(
    () => typeof window.__BLOKKLI__?.test?.applyFieldDiff === 'function',
  )
  return page.evaluate(
    ({ fieldName, value, uuid }) =>
      window.__BLOKKLI__!.test!.applyFieldDiff({ fieldName, value, uuid }),
    { fieldName, value, uuid },
  )
}

/**
 * Seed the field with `before`, then drive a chunk-level DiffApproval whose
 * segments come from `splitIntoSegments(before, after, 'markup')`. Applying
 * persists the reassembled hybrid value. Resolves on apply/cancel.
 *
 * The `data-test="diff-approval-highlight-item"` rectangles each carry a
 * `data-test-kind="segment"` attribute the test can use to assert per-chunk
 * highlights.
 */
export async function applyChunkFieldDiff(
  page: Page,
  args: { fieldName: string; uuid?: string; before: string; after: string },
): Promise<{ applied: boolean }> {
  await page.waitForFunction(
    () => typeof window.__BLOKKLI__?.test?.applyChunkFieldDiff === 'function',
  )
  return page.evaluate(
    (args) => window.__BLOKKLI__!.test!.applyChunkFieldDiff(args),
    args,
  )
}

/**
 * Drive a DiffApproval for named fields, resolved from the editable field
 * config rather than the rendered editable elements — the only way to target a
 * field that has no element of its own. Applying persists every accepted field.
 * Resolves on apply/cancel. Omit `uuid` for host-entity fields. A field can
 * name its own block (`uuid`), for an approval of several blocks' changes.
 */
export async function runFieldsDiffApproval(
  page: Page,
  args: {
    uuid?: string
    fields: Array<{ uuid?: string; fieldName: string; value: string }>
  },
): Promise<{ applied: boolean }> {
  await page.waitForFunction(
    () => typeof window.__BLOKKLI__?.test?.runFieldsDiffApproval === 'function',
  )
  return page.evaluate(
    (args) => window.__BLOKKLI__!.test!.runFieldsDiffApproval(args),
    args,
  )
}

/** The approval's panel: the list of all changes, over the editor's right edge. */
export function diffPanel(page: Page): Locator {
  return page.locator('[data-test="diff-approval-panel"]')
}

/**
 * The rows of the panel's list, one per change, in the order of the page.
 * `data-test-key` is the change's key (`<item>` for a whole text,
 * `<item>:<chunk>` for a chunk of one), `data-test-active` whether it's the
 * current one, `data-test-selected` whether it's accepted, `data-test-shown`
 * whether the page shows its text.
 */
export function diffRows(page: Page): Locator {
  return page.locator('[data-test="diff-approval-row"]')
}

/** The row of the current change: the one that the page shows. */
export function currentDiffRow(page: Page): Locator {
  return page.locator(
    '[data-test="diff-approval-row"][data-test-active="true"]',
  )
}

/**
 * The row of one chunk of a chunk-level DiffApproval. `segmentId` is the
 * chunk's place in the field's markup: `1` is its second block, `1/1` that
 * block's second child (a list's item).
 */
export function diffSegmentRow(page: Page, segmentId: string): Locator {
  return page.locator(
    `[data-test="diff-approval-row"][data-test-key$=":${segmentId}"]`,
  )
}

/** The changes of one block in the panel's list (the page's own: its uuid). */
export function diffGroup(page: Page, uuid: string): Locator {
  return page.locator(
    `[data-test="diff-approval-group"][data-test-uuid="${uuid}"]`,
  )
}

/**
 * Accept or reject the change of a row with its square. A rejection by a click
 * puts the cursor into the reason's field, where there is one.
 */
export async function toggleDiffRow(row: Locator): Promise<void> {
  const before = await row.getAttribute('data-test-selected')
  await row.locator('[data-test="diff-approval-toggle"]').click()
  await row
    .and(
      row
        .page()
        .locator(
          `[data-test-selected="${before === 'false' ? 'true' : 'false'}"]`,
        ),
    )
    .waitFor({ state: 'attached' })
}

/** Reject one chunk of a chunk-level DiffApproval, in the panel's list. */
export function rejectDiffSegment(
  page: Page,
  segmentId: string,
): Promise<void> {
  return toggleDiffRow(diffSegmentRow(page, segmentId))
}

/**
 * Click a button that ends the approval, and wait until its panel is gone.
 * After "Apply" it slides out for 300 ms, still with all its hooks: an
 * approval that opens meanwhile would be a second match of every locator.
 */
async function endDiff(page: Page, hook: string): Promise<void> {
  const panel = await diffPanel(page).elementHandle()
  await page.locator(`[data-test="${hook}"]`).click()
  await panel?.waitForElementState('hidden')
  await panel?.dispose()
}

/** Click the panel's Cancel button, and wait until the panel is gone. */
export function cancelDiff(page: Page): Promise<void> {
  return endDiff(page, 'diff-approval-cancel')
}

/**
 * For an `afterEach`: cancel an approval that a failed test left open, and
 * wait until no panel is there. The panel of an applied approval is still on
 * its way out for a moment: it takes no click, and is only waited for.
 */
export async function cancelLeftoverDiff(page: Page): Promise<void> {
  const isOpen = await page.evaluate(
    () => !!window.__BLOKKLI__?.app?.ui.isApproving.value,
  )
  if (isOpen) {
    // Applied and still being saved, the approval has no panel to click in.
    await page
      .locator('[data-test="diff-approval-cancel"]')
      .click({ timeout: 2000 })
      .catch(() => {})
  }
  await diffPanel(page).waitFor({ state: 'detached' })
}

/** Click the current row's Edit button (manual revision). */
export function editDiff(page: Page): Promise<void> {
  return page.locator('[data-test="diff-approval-edit"]').click()
}

/**
 * Click the Edit button on the active highlight pill (the in-canvas entry
 * point). The button renders per unit but is only shown for the active one,
 * hence the `:visible` filter.
 */
export function editDiffFromHighlight(page: Page): Promise<void> {
  return page
    .locator('[data-test="diff-approval-highlight-edit"]:visible')
    .click()
}

/**
 * Click the panel's Apply button, and wait until the panel is gone. What the
 * approval's owner does with the changes (a save) is not waited for.
 */
export function applyDiff(page: Page): Promise<void> {
  return endDiff(page, 'diff-approval-apply')
}
