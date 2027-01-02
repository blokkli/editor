import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import {
  applyDiff,
  cancelDiff,
  cancelLeftoverDiff,
  currentDiffRow,
  diffGroup,
  diffPanel,
  diffRows,
  runFieldsDiffApproval,
  toggleDiffRow,
} from './support/diff'
import { openSidebar } from './support/sidebar'
import { runComponentTool } from './support/agent'
import { storedFieldValue } from './support/editable'
import { countMutations, nextMutation } from './support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from './support/sandbox'
import { editorPath, openEditor } from './support/session'

// The page "Reading" (content/nodes/reading.yml): its teaser renders its title
// and lead without an element of their own, its text with one.
const TEASER = seedUuid('paragraph', 'reading-teaser')
const TEXT = seedUuid('paragraph', 'reading-text')

// A widget of the page "Widgets" (content/nodes/widgets.yml): its title is
// bound to an element, its text (`field_lead`) is only prop-mapped.
const WIDGET = seedUuid('paragraph', 'widgets-first')

/**
 * Changes of fields that have no editable element of their own.
 *
 * Such a field has no place on the page to draw a rectangle on. Its change is
 * a row of the panel's list like any other, decided by itself; while it's the
 * current one, its block is marked.
 *
 * `runFieldsDiffApproval` resolves fields from the editable field CONFIG, so
 * unlike the other scenarios it can target fields without an element.
 *
 * Page lifecycle: two pages, opened in parallel: the page "Reading" (`page`)
 * and the page "Widgets" (`widgetPage`), for a bound field next to an
 * element-less one on the same paragraph.
 */
describe('DiffApproval: fields without an element', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let widgetPage: Page
  let fieldSaves: () => number

  function rects(target: Page): Locator {
    return target.locator('[data-test="diff-approval-highlight-item"]')
  }

  function marker(target: Page): Locator {
    return target.locator('[data-test="diff-approval-marker"]')
  }

  /** Whether the marker lies on the block: their middles are the same. */
  async function markerIsOn(target: Page, uuid: string): Promise<boolean> {
    const frame = await marker(target).boundingBox()
    const block = await target
      .locator(`[data-bk-uuid="${uuid}"]`)
      .first()
      .boundingBox()
    if (!frame || !block) return false
    return (
      Math.abs(frame.x + frame.width / 2 - block.x - block.width / 2) < 3 &&
      Math.abs(frame.y + frame.height / 2 - block.y - block.height / 2) < 3
    )
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[page, widgetPage] = await Promise.all([
      openEditor(sandbox, 'Anna Keller', editorPath('/en/reading', 'reading')),
      openEditor(sandbox, 'Anna Keller', editorPath('/en/widgets', 'widgets')),
    ])
    fieldSaves = countMutations(page, 'pbUpdateFieldValue')
    await Promise.all([
      openSidebar(page, 'test-cases'),
      openSidebar(widgetPage, 'test-cases'),
    ])
  })

  afterAll(async () => {
    await Promise.all([page.close(), widgetPage.close()])
  })

  // A scenario left open would still have its rows in the panel when the next
  // test counts them, so make a failure fail only its own test.
  afterEach(async () => {
    for (const target of [page, widgetPage]) {
      await cancelLeftoverDiff(target)
    }
  })

  test('an element-less field is a row of its own, and its block is marked while it is the current one', async () => {
    const done = runFieldsDiffApproval(widgetPage, {
      uuid: WIDGET,
      fields: [
        { fieldName: 'field_title', value: 'A proposed title' },
        { fieldName: 'field_lead', value: 'A proposed text' },
      ],
    })
    await diffPanel(widgetPage).waitFor()

    // Both changes are listed, as the widget's.
    await expect.poll(() => diffRows(widgetPage).count()).toBe(2)
    expect(
      await diffGroup(widgetPage, WIDGET)
        .locator('[data-test="diff-approval-row"]')
        .count(),
    ).toBe(2)
    // Only `field_title` has an element to draw a rectangle on.
    await expect.poll(() => rects(widgetPage).count()).toBe(1)

    // The title is the first change: its rectangle says where it is.
    const titleKey = await rects(widgetPage).getAttribute('data-test-key')
    expect(await currentDiffRow(widgetPage).getAttribute('data-test-key')).toBe(
      titleKey,
    )
    expect(await rects(widgetPage).getAttribute('data-test-active')).toBe(
      'true',
    )
    expect(await marker(widgetPage).count()).toBe(0)

    // The text's change has no rectangle: its block is marked instead.
    await widgetPage.keyboard.press('ArrowDown')
    await expect.poll(() => marker(widgetPage).count()).toBe(1)
    await expect.poll(() => markerIsOn(widgetPage, WIDGET)).toBe(true)
    expect(
      await currentDiffRow(widgetPage).getAttribute('data-test-key'),
    ).not.toBe(titleKey)
    expect(
      (await currentDiffRow(widgetPage).locator('ins').allTextContents()).join(
        ' ',
      ),
    ).toContain('proposed')
    // The widget shows the text through a prop, so the page does show it.
    expect(
      await currentDiffRow(widgetPage).getAttribute('data-test-shown'),
    ).toBe('true')
    expect(await rects(widgetPage).getAttribute('data-test-active')).toBe(
      'false',
    )

    await cancelDiff(widgetPage)
    expect((await done).applied).toBe(false)
  })

  // The marker is as large as the block, and the title's rectangle lies inside
  // it: the click must reach the title.
  test('a click on a field inside the marked block goes to that field', async () => {
    const done = runFieldsDiffApproval(widgetPage, {
      uuid: WIDGET,
      fields: [
        { fieldName: 'field_title', value: 'Click-priority title' },
        { fieldName: 'field_lead', value: 'Click-priority text' },
      ],
    })
    await diffPanel(widgetPage).waitFor()
    await expect.poll(() => rects(widgetPage).count()).toBe(1)

    // Make the text's change the current one, via the keyboard so no click is
    // involved — otherwise this assertion could pass on the initial selection.
    await widgetPage.keyboard.press('ArrowDown')
    await expect.poll(() => marker(widgetPage).count()).toBe(1)

    await rects(widgetPage).locator('button').first().click()
    await expect
      .poll(() => rects(widgetPage).getAttribute('data-test-active'))
      .toBe('true')
    // The list follows the page.
    expect(await currentDiffRow(widgetPage).getAttribute('data-test-key')).toBe(
      await rects(widgetPage).getAttribute('data-test-key'),
    )
    expect(await marker(widgetPage).count()).toBe(0)

    await cancelDiff(widgetPage)
    expect((await done).applied).toBe(false)
  })

  test('two element-less fields on one block are decided one by one', async () => {
    const leadBefore = await storedFieldValue(page, TEASER, 'field_lead')
    const saves = fieldSaves()

    const done = runFieldsDiffApproval(page, {
      uuid: TEASER,
      fields: [
        { fieldName: 'field_title', value: 'An accepted title' },
        { fieldName: 'field_lead', value: 'A rejected lead' },
      ],
    })
    await diffPanel(page).waitFor()

    // Neither field has an element: two rows, no rectangle, and the teaser is
    // marked for the current one.
    await expect.poll(() => diffRows(page).count()).toBe(2)
    expect(await rects(page).count()).toBe(0)
    await expect.poll(() => markerIsOn(page, TEASER)).toBe(true)
    expect(
      await page.locator('[data-test="diff-approval-position"]').textContent(),
    ).toContain('1 / 2')

    // The teaser previews both values through its props mapping.
    const teaser = page.locator(`[data-bk-uuid="${TEASER}"]`)
    await expect.poll(() => teaser.textContent()).toContain('An accepted title')
    expect(await teaser.textContent()).toContain('A rejected lead')

    // The lead is rejected: the teaser shows the lead it has.
    await toggleDiffRow(diffRows(page).nth(1))
    await expect
      .poll(() => teaser.textContent())
      .not.toContain('A rejected lead')
    expect(await teaser.textContent()).toContain('An accepted title')

    const title = nextMutation(
      page,
      'pbUpdateFieldValue',
      (v) => v.fieldName === 'field_title',
    )
    await applyDiff(page)
    expect((await done).applied).toBe(true)
    await title

    // Only the title was written.
    expect(fieldSaves()).toBe(saves + 1)
    expect(await storedFieldValue(page, TEASER, 'field_title')).toBe(
      'An accepted title',
    )
    expect(await storedFieldValue(page, TEASER, 'field_lead')).toBe(leadBefore)
  })

  // A text's changes are its changed chunks, and a text without one would have
  // nothing to decide: no row, and a tool call that can never be completed.
  //
  // Segmentation parses both values into blocks, which drops the whitespace
  // between them — so a value differing ONLY there passes the tool's
  // "unchanged?" check and then yields segments with no changed chunk. The
  // `segmentsHaveChanges` guard makes it one change of the whole text.
  test('a whitespace-only change still offers something to approve', async () => {
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await runComponentTool(page, 'update_text_fields', {
      updates: [
        {
          uuid: TEXT,
          fieldName: 'field_text',
          value: '<p>Alpha</p><p>Beta</p>',
        },
      ],
      requireApproval: false,
    })
    await stored

    const done = runComponentTool(page, 'update_text_fields', {
      updates: [
        {
          uuid: TEXT,
          fieldName: 'field_text',
          value: '<p>Alpha</p>\n<p>Beta</p>',
        },
      ],
    })

    // The panel has to appear at all — that is the regression.
    await diffPanel(page).waitFor({ state: 'visible' })
    await expect.poll(() => diffRows(page).count()).toBe(1)
    // Whole-field, not a chunk: there is no changed chunk to point at.
    expect(await diffRows(page).getAttribute('data-test-kind')).toBe('whole')
    await expect.poll(() => rects(page).count()).toBe(1)
    expect(await rects(page).getAttribute('data-test-kind')).toBe('whole')

    await cancelDiff(page)
    await done
  })

  test('with all of a block rejected, none of its fields is written', async () => {
    const before = {
      title: await storedFieldValue(page, TEASER, 'field_title'),
      lead: await storedFieldValue(page, TEASER, 'field_lead'),
    }
    const saves = fieldSaves()

    const done = runFieldsDiffApproval(page, {
      uuid: TEASER,
      fields: [
        { fieldName: 'field_title', value: 'Rejected title' },
        { fieldName: 'field_lead', value: 'Rejected lead' },
      ],
    })
    await diffPanel(page).waitFor()
    await expect.poll(() => diffRows(page).count()).toBe(2)

    await diffGroup(page, TEASER)
      .locator('[data-test="diff-approval-reject-all"]')
      .click()
    await expect
      .poll(() =>
        page
          .locator(
            '[data-test="diff-approval-row"][data-test-selected="false"]',
          )
          .count(),
      )
      .toBe(2)
    // The teaser shows what it has.
    const teaser = page.locator(`[data-bk-uuid="${TEASER}"]`)
    await expect.poll(() => teaser.textContent()).not.toContain('Rejected')

    await applyDiff(page)
    expect((await done).applied).toBe(true)

    expect(fieldSaves()).toBe(saves)
    expect(await storedFieldValue(page, TEASER, 'field_title')).toBe(
      before.title,
    )
    expect(await storedFieldValue(page, TEASER, 'field_lead')).toBe(before.lead)
  })
})
