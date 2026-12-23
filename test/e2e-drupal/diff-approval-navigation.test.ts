import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import type { BatchRewriteResult } from '../../src/modules/agent/runtime/app/tools/update_text_fields/index'
import { runComponentTool } from './support/agent'
import { pointAt } from './support/blocks'
import { applyDiff, cancelDiff } from './support/diff'
import { editableElement, pageEditableElement } from './support/editable'
import { nextMutation } from './support/mutations'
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
const WIDGET = seedUuid('paragraph', 'editables-widget')
const LAST = seedUuid('paragraph', 'editables-last')

/** The proposals, from the bottom of the page to its top. */
const UPDATES = [
  { uuid: LAST, fieldName: 'field_title', value: 'A proposed last title' },
  { uuid: WIDGET, fieldName: 'field_title', value: 'A proposed widget' },
  { uuid: TEXT, fieldName: 'field_text', value: '<p>A proposed text.</p>' },
  { uuid: TITLE, fieldName: 'field_title', value: 'A proposed first title' },
  { uuid: PAGE, fieldName: 'field_lead', value: 'A proposed lead.' },
  { uuid: PAGE, fieldName: 'title', value: 'A proposed page title' },
]

/**
 * How a user gets from one proposal to the next: in the order of the page, with
 * the keyboard or a click, and the page scrolls along.
 *
 * Page lifecycle: one editor page with the `test-cases` sidebar open. Nothing
 * is stored before the last test. `afterEach` cancels an approval that a failed
 * test left open.
 */
describe('Going through the proposals', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  /** The fields with a proposal, in the order of the page. */
  let fields: { name: string; element: Locator }[]

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/editable-fields', 'editables'),
    )
    await openSidebar(page, 'test-cases')
    fields = [
      { name: 'page title', element: pageEditableElement(page, 'title') },
      { name: 'page lead', element: pageEditableElement(page, 'field_lead') },
      {
        name: 'first title',
        element: editableElement(page, TITLE, 'field_title'),
      },
      { name: 'text', element: editableElement(page, TEXT, 'field_text') },
      {
        name: 'widget title',
        element: editableElement(page, WIDGET, 'field_title'),
      },
      {
        name: 'last title',
        element: editableElement(page, LAST, 'field_title'),
      },
    ]
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    const cancel = page.locator('[data-test="diff-approval-cancel"]')
    if (await cancel.isVisible()) {
      await cancel.click()
      await cancel.waitFor({ state: 'detached' })
    }
  })

  function propose(): Promise<BatchRewriteResult> {
    return runComponentTool<BatchRewriteResult>(page, 'update_text_fields', {
      updates: UPDATES,
    })
  }

  function activeFrame(): Locator {
    return page.locator(
      '[data-test="diff-approval-highlight-item"][data-test-active="true"]',
    )
  }

  /** The field that the active frame lies on: its middle is the field's. */
  async function activeField(): Promise<string | undefined> {
    const frame = await activeFrame().boundingBox()
    if (!frame) return
    for (const { name, element } of fields) {
      const box = await element.boundingBox()
      if (
        box &&
        Math.abs(box.x + box.width / 2 - frame.x - frame.width / 2) < 3 &&
        Math.abs(box.y + box.height / 2 - frame.y - frame.height / 2) < 3
      ) {
        return name
      }
    }
  }

  async function isOnScreen(target: Locator): Promise<boolean> {
    const box = (await target.boundingBox())!
    return box.y > 0 && box.y + box.height < page.viewportSize()!.height
  }

  test('they come in the order of the page, forwards and backwards, and start again at the end', async () => {
    const done = propose()
    await activeFrame().waitFor()
    // Every proposal shows in place.
    for (const { element } of fields) {
      await expect.poll(() => element.locator('ins').count()).toBeGreaterThan(0)
    }

    const names = fields.map((field) => field.name)
    await expect.poll(activeField).toBe(names[0])
    for (const name of names.slice(1)) {
      await page.keyboard.press('Tab')
      await expect.poll(activeField).toBe(name)
    }
    await page.keyboard.press('ArrowDown')
    await expect.poll(activeField).toBe(names[0])

    await page.keyboard.press('Shift+Tab')
    await expect.poll(activeField).toBe(names.at(-1))
    await page.keyboard.press('ArrowUp')
    await expect.poll(activeField).toBe(names.at(-2))

    await cancelDiff(page)
    await done
  })

  test('the page scrolls to the proposal', async () => {
    const done = propose()
    await activeFrame().waitFor()
    const first = fields[0]!.element
    const last = fields.at(-1)!.element
    await expect.poll(() => isOnScreen(first)).toBe(true)
    expect(await isOnScreen(last)).toBe(false)

    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => isOnScreen(last)).toBe(true)
    expect(await isOnScreen(first)).toBe(false)

    await page.keyboard.press('Tab')
    await expect.poll(() => isOnScreen(first)).toBe(true)

    await cancelDiff(page)
    await done
  })

  test('a click on a text with a proposal goes to it', async () => {
    const done = propose()
    await activeFrame().waitFor()
    await expect.poll(activeField).toBe('page title')
    for (const index of [2, 5, 1]) {
      const { name, element } = fields[index]!
      const { x, y } = await pointAt(page, element)
      await page.mouse.click(x, y)
      await expect.poll(activeField).toBe(name)
    }
    await cancelDiff(page)
    await done
  })

  // Last: it stores the accepted proposals.
  test('a rejected proposal is not stored, and its reason reaches the agent', async () => {
    const done = propose()
    await activeFrame().waitFor()
    await page.keyboard.press('Tab')
    await expect.poll(activeField).toBe('page lead')
    const lead = fields[1]!.element
    await page.keyboard.press('Space')
    // Rejected, the field shows what it has.
    await expect.poll(() => lead.locator('ins').count()).toBe(0)
    expect((await lead.textContent())?.trim()).toBe('The lead of the page.')

    // The keys that go through the proposals are letters here.
    const reason = page.locator('[data-test="diff-approval-reason"]')
    await reason.fill('Keep')
    await reason.press('End')
    await reason.press('Space')
    await reason.pressSequentially('it')
    expect(await reason.inputValue()).toBe('Keep it')
    await expect.poll(activeField).toBe('page lead')

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    const names = (await stored).items.map(
      (item) => `${item?.uuid}:${item?.name}`,
    )
    expect(names).not.toContain(`${PAGE}:field_lead`)
    expect(names).toHaveLength(UPDATES.length - 1)
    const result = await done
    expect(result.acceptedCount).toBe(UPDATES.length - 1)
    expect(JSON.stringify(result)).toContain('Keep it')

    await expect
      .poll(async () => (await fields[0]!.element.textContent())?.trim())
      .toBe('A proposed page title')
    expect((await lead.textContent())?.trim()).toBe('The lead of the page.')
  })
})
