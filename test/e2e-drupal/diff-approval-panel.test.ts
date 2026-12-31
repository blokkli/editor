import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import type { BatchRewriteResult } from '../../src/modules/agent/runtime/app/tools/update_text_fields/index'
import { runComponentTool } from './support/agent'
import { pointAt } from './support/blocks'
import {
  cancelDiff,
  cancelLeftoverDiff,
  diffGroup,
  diffPanel,
  diffRows,
  toggleDiffRow,
} from './support/diff'
import { editableElement, storedFieldValue } from './support/editable'
import { countMutations, nextMutation } from './support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from './support/sandbox'
import { editorPath, openEditor } from './support/session'
import { openSidebar } from './support/sidebar'

// The page "Editable fields" (content/nodes/editables.yml).
const PAGE = seedUuid('node', 'editables')
const TITLE = seedUuid('paragraph', 'editables-title')
const TEXT = seedUuid('paragraph', 'editables-text')
const LAST = seedUuid('paragraph', 'editables-last')

/**
 * The proposals: six changes of five texts. The text has two, a new first
 * paragraph and its one paragraph rewritten.
 */
const UPDATES = [
  { uuid: PAGE, fieldName: 'title', value: 'A proposed page title' },
  { uuid: PAGE, fieldName: 'field_lead', value: 'A proposed lead.' },
  { uuid: TITLE, fieldName: 'field_title', value: 'A proposed first title' },
  {
    uuid: TEXT,
    fieldName: 'field_text',
    value: '<p>A new first paragraph.</p><p>A rich text, rewritten.</p>',
  },
  { uuid: LAST, fieldName: 'field_title', value: 'A proposed last title' },
]

/**
 * The approval's panel: the list of all changes over the editor's right edge,
 * by block. What a user does there, with the pointer and with the keys.
 *
 * Page lifecycle: one editor page with the `test-cases` sidebar open. Nothing
 * is stored before the last test. `afterEach` cancels an approval that a failed
 * test left open.
 */
describe("The approval's panel", async () => {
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
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    await cancelLeftoverDiff(page)
  })

  async function propose(): Promise<{ done: Promise<BatchRewriteResult> }> {
    const done = runComponentTool<BatchRewriteResult>(
      page,
      'update_text_fields',
      { updates: UPDATES },
    )
    await diffPanel(page).waitFor()
    await activeFrame().waitFor()
    // In an object: awaiting a promise would wait for its end.
    return { done }
  }

  function activeFrame(): Locator {
    return page.locator(
      '[data-test="diff-approval-highlight-item"][data-test-active="true"]',
    )
  }

  /** The rows of a block's changes. */
  function rowsOf(uuid: string): Locator {
    return diffGroup(page, uuid).locator('[data-test="diff-approval-row"]')
  }

  /** "2 / 6": which change is the current one. */
  async function position(): Promise<string> {
    const text = await page
      .locator('[data-test="diff-approval-position"]')
      .textContent()
    return (text ?? '').replace(/\s+/g, ' ').trim()
  }

  /** The hook of the field that has the cursor, or null when none has. */
  function focusedField(): Promise<string | null> {
    return page.evaluate(() => {
      const active = document.activeElement
      return active instanceof HTMLTextAreaElement
        ? active.getAttribute('data-test')
        : null
    })
  }

  function rejectedCount(): Promise<number> {
    return page
      .locator('[data-test="diff-approval-row"][data-test-selected="false"]')
      .count()
  }

  test('the list has every change by block, and goes with the page', async () => {
    const { done } = await propose()

    await expect.poll(() => diffRows(page).count()).toBe(6)
    expect(await rowsOf(PAGE).count()).toBe(2)
    expect(await rowsOf(TEXT).count()).toBe(2)
    expect(await position()).toBe('1 / 6')
    // A row has its change: what goes and what comes.
    const first = rowsOf(TITLE)
    expect((await first.locator('ins').allTextContents()).join(' ')).toContain(
      'proposed',
    )
    expect((await first.locator('del').allTextContents()).join(' ')).toContain(
      'The',
    )

    // A click on a change on the page: its row is the current one, in view.
    const last = editableElement(page, LAST, 'field_title')
    const { x, y } = await pointAt(page, last)
    await page.mouse.click(x, y)
    await expect
      .poll(() => rowsOf(LAST).getAttribute('data-test-active'))
      .toBe('true')
    expect(await position()).toBe('6 / 6')
    await expect
      .poll(async () => {
        const row = (await rowsOf(LAST).boundingBox())!
        return row.y > 0 && row.y + row.height < page.viewportSize()!.height
      })
      .toBe(true)

    // A click on a row: the page shows its change.
    await first.click()
    await expect.poll(() => first.getAttribute('data-test-active')).toBe('true')
    expect(await activeFrame().getAttribute('data-test-key')).toBe(
      await first.getAttribute('data-test-key'),
    )
    expect(await position()).toBe('3 / 6')
    await expect
      .poll(async () => {
        const box = await editableElement(
          page,
          TITLE,
          'field_title',
        ).boundingBox()
        return !!box && box.y > 0 && box.y < page.viewportSize()!.height
      })
      .toBe(true)

    // The buttons beside the count, and their keys.
    await page.locator('[data-test="diff-approval-next"]').click()
    await expect.poll(position).toBe('4 / 6')
    await page.keyboard.press('ArrowRight')
    await expect.poll(position).toBe('5 / 6')
    await page.locator('[data-test="diff-approval-prev"]').click()
    await expect.poll(position).toBe('4 / 6')
    await page.keyboard.press('ArrowLeft')
    await expect.poll(position).toBe('3 / 6')

    await cancelDiff(page)
    await done
  })

  test('the keys stay with the changes after Space', async () => {
    const { done } = await propose()
    const title = rowsOf(PAGE).first()

    // Rejected with a key, the cursor goes nowhere: the same key takes the
    // decision back, and the next one goes on.
    await page.keyboard.press('Space')
    await expect
      .poll(() => title.getAttribute('data-test-selected'))
      .toBe('false')
    expect(await focusedField()).toBeNull()
    await page.keyboard.press('Space')
    await expect
      .poll(() => title.getAttribute('data-test-selected'))
      .toBe('true')
    await page.keyboard.press('Tab')
    await expect.poll(position).toBe('2 / 6')

    // A click on a button of the panel leaves no button with the cursor
    // either: Space would press it again.
    await toggleDiffRow(title)
    await page.keyboard.press('Escape')
    await toggleDiffRow(title)
    expect(await title.getAttribute('data-test-selected')).toBe('true')
    expect(
      await page.evaluate(() => document.activeElement?.tagName ?? null),
    ).not.toBe('BUTTON')

    await cancelDiff(page)
    await done
  })

  test('R goes to the reason, Tab and Escape leave it', async () => {
    const { done } = await propose()
    const title = rowsOf(PAGE).first()
    const reason = title.locator('[data-test="diff-approval-reason"]')

    // R rejects the current change and puts the cursor into its reason. The
    // letter itself isn't typed.
    expect(await reason.count()).toBe(0)
    await page.keyboard.press('r')
    await expect.poll(focusedField).toBe('diff-approval-reason')
    expect(await title.getAttribute('data-test-selected')).toBe('false')
    await page.keyboard.type('Too formal, really')
    expect(await reason.inputValue()).toBe('Too formal, really')
    expect(await position()).toBe('1 / 6')

    // Tab leaves the field and goes on, with Shift back.
    await page.keyboard.press('Tab')
    await expect.poll(position).toBe('2 / 6')
    expect(await focusedField()).toBeNull()
    await page.keyboard.press('Shift+Tab')
    await expect.poll(position).toBe('1 / 6')

    // R again: the change stays rejected, the cursor is in its reason.
    await page.keyboard.press('r')
    await expect.poll(focusedField).toBe('diff-approval-reason')
    expect(await title.getAttribute('data-test-selected')).toBe('false')
    // Escape only leaves the field.
    await page.keyboard.press('Escape')
    await expect.poll(focusedField).toBeNull()
    expect(await diffPanel(page).isVisible()).toBe(true)
    expect(await position()).toBe('1 / 6')

    // Accepted, the change has no reason to give; rejected again, it has the
    // one it had.
    await page.keyboard.press('Space')
    await expect.poll(() => reason.count()).toBe(0)
    await page.keyboard.press('Space')
    await expect.poll(() => reason.count()).toBe(1)
    expect(await reason.inputValue()).toBe('Too formal, really')

    await cancelDiff(page)
    await done
  })

  test('all changes of a block are rejected and accepted at once', async () => {
    const { done } = await propose()
    const text = editableElement(page, TEXT, 'field_text')
    await expect.poll(() => text.locator('ins').count()).toBeGreaterThan(0)

    await diffGroup(page, TEXT)
      .locator('[data-test="diff-approval-reject-all"]')
      .click()
    await expect.poll(rejectedCount).toBe(2)
    expect(
      await rowsOf(TEXT).evaluateAll((rows) =>
        rows.map((row) => row.getAttribute('data-test-selected')),
      ),
    ).toEqual(['false', 'false'])
    // The page shows the text as it is. The paragraph that doesn't come is
    // still there, struck through: its change stays in its place.
    await expect.poll(() => text.locator('ins').count()).toBe(0)
    expect(await text.textContent()).toContain('A rich text.')
    expect(await text.textContent()).not.toContain('rewritten')
    expect((await text.locator('del').allTextContents()).join(' ')).toBe(
      'A new first paragraph.',
    )
    // One field for the reason of both, with the cursor in it.
    await expect.poll(focusedField).toBe('diff-approval-shared-reason')
    expect(await diffGroup(page, TEXT).getAttribute('data-test-single')).toBe(
      'true',
    )

    await diffGroup(page, TEXT)
      .locator('[data-test="diff-approval-accept-all"]')
      .click()
    await expect.poll(rejectedCount).toBe(0)
    await expect.poll(() => text.locator('ins').count()).toBeGreaterThan(0)
    expect(await diffGroup(page, TEXT).getAttribute('data-test-single')).toBe(
      'false',
    )

    await cancelDiff(page)
    await done
  })

  test('a narrow window has the panel over all of it', async () => {
    const size = page.viewportSize()!
    const { done } = await propose()
    // In from the right edge, where it then lies beside the page.
    await expect
      .poll(async () => {
        const box = (await diffPanel(page).boundingBox())!
        return Math.round(box.x + box.width)
      })
      .toBe(size.width)
    const wide = (await diffPanel(page).boundingBox())!
    expect(wide.x).toBeGreaterThan(size.width / 2)

    await page.setViewportSize({ width: 700, height: size.height })
    await expect
      .poll(async () => {
        const box = await diffPanel(page).boundingBox()
        return box && [Math.round(box.x), Math.round(box.width)]
      })
      .toEqual([0, 700])
    await page.setViewportSize(size)

    await cancelDiff(page)
    await done
  })

  // Last: it stores the accepted proposals.
  test('the reasons reach the agent: one of a change, and one for all of a block', async () => {
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')
    const { done } = await propose()

    // A rejection by a click puts the cursor into its reason.
    const newParagraph = rowsOf(TEXT).first()
    await toggleDiffRow(newParagraph)
    await expect.poll(focusedField).toBe('diff-approval-reason')
    await page.keyboard.type('No new paragraph')
    // The text's other change is still accepted: a reason of its own.
    expect(await diffGroup(page, TEXT).getAttribute('data-test-single')).toBe(
      'false',
    )

    // Both of the page's own changes are rejected: one field for both.
    await diffGroup(page, PAGE)
      .locator('[data-test="diff-approval-reject-all"]')
      .click()
    const shared = diffGroup(page, PAGE).locator(
      '[data-test="diff-approval-shared-reason"]',
    )
    await expect.poll(focusedField).toBe('diff-approval-shared-reason')
    expect(
      await diffGroup(page, PAGE)
        .locator('[data-test="diff-approval-reason"]')
        .count(),
    ).toBe(0)
    await page.keyboard.type('Leave the\npage as it is')

    // One of them accepted after all: the reason stays with the other.
    const title = rowsOf(PAGE).first()
    const lead = rowsOf(PAGE).nth(1)
    await toggleDiffRow(title)
    await expect.poll(() => shared.count()).toBe(0)
    expect(
      await lead.locator('[data-test="diff-approval-reason"]').inputValue(),
    ).toBe('Leave the\npage as it is')
    // And rejected again: the lead has its reason, so each has its own field.
    await toggleDiffRow(title)
    await expect
      .poll(() =>
        diffGroup(page, PAGE)
          .locator('[data-test="diff-approval-reason"]')
          .count(),
      )
      .toBe(2)
    expect(await shared.count()).toBe(0)

    // Applied with two clicks in a row: stored once.
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await page.locator('[data-test="diff-approval-apply"]').dblclick()
    const names = (await stored).items.map(
      (item) => `${item?.uuid}:${item?.name}`,
    )
    expect(names.sort()).toEqual(
      [
        `${TITLE}:field_title`,
        `${TEXT}:field_text`,
        `${LAST}:field_title`,
      ].sort(),
    )
    const result = await done
    await diffPanel(page).waitFor({ state: 'detached' })
    expect(writes()).toBe(1)

    // Three of the six changes were accepted: a chunk counts as a change.
    expect(result.acceptedCount).toBe(3)
    const told = JSON.stringify(result)
    expect(told).toContain('No new paragraph')
    // A reason is one line for the model.
    expect(told).toContain('Leave the page as it is')
    expect(told).not.toContain('Leave the\\npage')

    // The text has its rewritten paragraph, without the new one.
    expect(await storedFieldValue(page, TEXT, 'field_text')).toBe(
      '<p>A rich text, rewritten.</p>',
    )
  })
})
