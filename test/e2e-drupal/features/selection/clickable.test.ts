import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { pointAt } from '../../support/blocks'
import { selectedUuids } from '../../support/selection'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

/**
 * v-blokkli-clickable: while editing, a click on a clickable element of a
 * selected block goes to the element, not to the canvas's selection or double
 * click. On the hydration page (content/nodes/hydration.yml), whose first block
 * is a test fragment with a button that counts its clicks.
 */

const FRAGMENT = seedUuid('paragraph', 'hydration-default')

describe('Clickable elements', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/hydration', 'hydration'),
    )
  })

  afterAll(async () => {
    await page.close()
  })

  test('the first click selects the block, then clicks go to the element', async () => {
    const button = page.locator('[data-test="hydration-default-button"]')
    const count = () => button.getAttribute('data-test-count')
    const isSelected = async () =>
      (await selectedUuids(page)).includes(FRAGMENT)
    const { x, y } = await pointAt(page, button)

    // Not selected: the click selects the block, as for any.
    await page.evaluate(() => {
      window.__BLOKKLI__!.app!.eventBus.emit('select:host')
    })
    await expect.poll(isSelected).toBe(false)
    await page.mouse.click(x, y)
    await expect.poll(isSelected).toBe(true)
    expect(await count()).toBe('0')

    // Selected: the click is the button's.
    await page.mouse.click(x, y)
    await expect.poll(count).toBe('1')

    // Two quick clicks are two clicks, not a double click on the block.
    await page.evaluate(() => {
      window.__BLOKKLI__!.app!.eventBus.on('item:doubleClick', () => {
        document.body.dataset.testDoubleClick = 'true'
      })
    })
    await page.mouse.dblclick(x, y)
    await expect.poll(count).toBe('3')
    expect(
      await page.evaluate(() => document.body.dataset.testDoubleClick),
    ).toBeUndefined()

    // With Shift held, the canvas selects as usual: the only selected block
    // is unselected, and the button gets nothing.
    await page.keyboard.down('Shift')
    await page.mouse.click(x, y)
    await page.keyboard.up('Shift')
    await expect.poll(isSelected).toBe(false)
    expect(await count()).toBe('3')
  })
})
