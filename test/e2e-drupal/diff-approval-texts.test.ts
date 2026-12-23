import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import type { BatchRewriteResult } from '../../src/modules/agent/runtime/app/tools/update_text_fields/index'
import { runComponentTool } from './support/agent'
import { compositionText } from './support/composition'
import { applyDiff, cancelDiff, editDiff } from './support/diff'
import {
  editableElement,
  editableOverlay,
  plaintextEditor,
} from './support/editable'
import { fragmentText } from './support/fragments'
import { nextMutation } from './support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from './support/sandbox'
import { editorPath, openEditor } from './support/session'
import { openSidebar } from './support/sidebar'
import { undo } from './support/toolbar'

/** A paragraph whose texts share one field, and two of them. */
const PARAGRAPHS = [
  {
    name: 'a fragment',
    // content/nodes/fragment-texts.yml
    path: editorPath('/en/fragment-texts', 'fragment-texts'),
    uuid: seedUuid('paragraph', 'fragment-texts'),
    plain: fragmentText('title'),
    markup: fragmentText('intro'),
  },
  {
    name: 'a composition',
    // content/nodes/texts-composition.yml
    path: editorPath('/en/texts-composition', 'texts-composition'),
    uuid: seedUuid('paragraph', 'texts-composition'),
    plain: compositionText('title'),
    markup: compositionText('intro'),
  },
]

/**
 * The proposals for the texts of a fragment and of a composition show where the
 * texts are, as for any other field: the texts share one field of the
 * paragraph, and each has an element of its own.
 *
 * Page lifecycle: one editor page per paragraph with the `test-cases` sidebar
 * open. Each test leaves the texts as they are stored in the fixture.
 */
describe.each(PARAGRAPHS)(
  'The proposals for the texts of $name',
  async ({ path, uuid, plain, markup }) => {
    const sandbox = workerSandbox()
    await setup({ host: sandboxHost(sandbox) })

    let page: Page

    beforeAll(async () => {
      resetSandbox(sandbox)
      page = await openEditor(sandbox, 'Anna Keller', path)
      await openSidebar(page, 'test-cases')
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

    const element = (fieldName: string): Locator =>
      editableElement(page, uuid, fieldName)

    async function propose(
      updates: { fieldName: string; value: string }[],
    ): Promise<{ done: Promise<BatchRewriteResult> }> {
      const done = runComponentTool<BatchRewriteResult>(
        page,
        'update_text_fields',
        { updates: updates.map((update) => ({ uuid, ...update })) },
      )
      await page
        .locator('[data-test="diff-approval-apply"]')
        .waitFor({ state: 'visible' })
      // In an object: awaiting a promise would wait for its end.
      return { done }
    }

    test('each shows in its own text, and cancelling brings both back', async () => {
      const before = {
        plain: await element(plain).innerHTML(),
        markup: await element(markup).innerHTML(),
      }
      const { done } = await propose([
        { fieldName: plain, value: 'A proposed heading' },
        { fieldName: markup, value: '<p>A <em>proposed</em> paragraph.</p>' },
      ])
      await expect
        .poll(() => element(plain).locator('ins').allTextContents())
        .toContainEqual(expect.stringContaining('proposed'))
      expect(await element(plain).textContent()).not.toContain('paragraph')
      await expect
        .poll(async () =>
          (await element(markup).locator('ins').allTextContents()).join(' '),
        )
        .toContain('proposed')
      expect(await element(markup).textContent()).not.toContain('heading')
      const frames = page.locator('[data-test="diff-approval-highlight-item"]')
      expect(await frames.count()).toBe(2)

      await cancelDiff(page)
      await done
      expect(await element(plain).innerHTML()).toBe(before.plain)
      expect(await element(markup).innerHTML()).toBe(before.markup)
    })

    test('an accepted one is stored and shown, a rejected one is not', async () => {
      const before = {
        plain: await element(plain).innerHTML(),
        markup: await element(markup).innerHTML(),
      }
      const { done } = await propose([
        { fieldName: plain, value: 'An accepted heading' },
        { fieldName: markup, value: '<p>A rejected paragraph.</p>' },
      ])
      // The active proposal is one of the two: reject the markup's.
      const active = page.locator(
        '[data-test="diff-approval-highlight-item"][data-test-active="true"]',
      )
      await active.waitFor()
      const isOnMarkup = async () => {
        const frame = (await active.boundingBox())!
        const box = (await element(markup).boundingBox())!
        return Math.abs(frame.y + frame.height / 2 - box.y - box.height / 2) < 3
      }
      if (!(await isOnMarkup())) {
        await page.keyboard.press('Tab')
      }
      await expect.poll(isOnMarkup).toBe(true)
      expect(await element(markup).locator('ins').count()).toBeGreaterThan(0)
      await page.keyboard.press('Space')
      await expect
        .poll(() => element(markup).locator('ins, del').count())
        .toBe(0)
      expect(await element(markup).textContent()).not.toContain('rejected')

      const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
      await applyDiff(page)
      expect((await stored).items).toEqual([
        { uuid, name: plain, value: 'An accepted heading' },
      ])
      await done
      await expect
        .poll(async () => (await element(plain).textContent())?.trim())
        .toBe('An accepted heading')
      expect(await element(plain).locator('ins, del').count()).toBe(0)
      await expect.poll(() => element(markup).innerHTML()).toBe(before.markup)

      const undone = nextMutation(page, 'pbSetHistoryIndex')
      await undo(page)
      await undone
      await expect.poll(() => element(plain).innerHTML()).toBe(before.plain)
    })

    test('one can be revised before it is applied', async () => {
      const before = await element(plain).innerHTML()
      const { done } = await propose([
        { fieldName: plain, value: 'A suggestion' },
      ])
      await editDiff(page)
      await editableOverlay(page).waitFor({ state: 'visible' })
      await expect
        .poll(() => plaintextEditor(page).inputValue())
        .toBe('A suggestion')
      await plaintextEditor(page).fill('A revised suggestion')
      await expect
        .poll(async () => (await element(plain).textContent())?.trim())
        .toBe('A revised suggestion')
      await page.keyboard.press('Enter')
      await editableOverlay(page).waitFor({ state: 'detached' })
      await expect
        .poll(() => element(plain).locator('ins').count())
        .toBeGreaterThan(0)

      const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
      await applyDiff(page)
      expect((await stored).items).toEqual([
        { uuid, name: plain, value: 'A revised suggestion' },
      ])
      expect((await done).editedByUser?.[uuid]?.[plain]?.value).toBe(
        'A revised suggestion',
      )

      const undone = nextMutation(page, 'pbSetHistoryIndex')
      await undo(page)
      await undone
      await expect.poll(() => element(plain).innerHTML()).toBe(before)
    })
  },
)
