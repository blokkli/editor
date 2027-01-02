import { setup, url } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { selectBlock } from '../../support/blocks'
import { recordHydrationMessages } from '../../support/hydration'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import {
  editorPath,
  openAnonymousPage,
  openEditor,
} from '../../support/session'

const PATH = '/en/flip-composition'

const BEHIND = seedUuid('paragraph', 'flip-behind')

/**
 * A component of the site's own in a composition: `<Flip>`
 * (sandbox/frontend/blokkli/composition/components/Flip), a card whose button
 * turns it over. Like blökkli's mechanics, it shows a block selected on its
 * hidden face while editing, with what #blokkli/composition/mechanics gives
 * a project. The fixture (content/nodes/flip-composition.yml) has a link on
 * the back.
 *
 * Page lifecycle: an anonymous page for the page as visitors see it, then one
 * editor page.
 */
describe('composition: a component of the site', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  test('on the page, its button turns it over', async () => {
    const page = await openAnonymousPage(sandbox, { public: true })
    const messages = recordHydrationMessages(page)
    const response = await page.goto(url(PATH), { waitUntil: 'hydration' })
    expect(response?.status()).toBe(200)

    const front = page.locator('[data-bkc] [data-side="front"]')
    const back = page.locator('[data-bkc] [data-side="back"]')
    const link = page.locator('[data-bkc-child="behind"]')
    const button = page.locator('[data-bkc] [data-part="trigger"]')
    expect(await front.getAttribute('data-state')).toBe('active')
    expect(await back.getAttribute('data-state')).toBe('inactive')
    expect(await link.isVisible()).toBe(false)

    await button.click()
    await expect.poll(() => back.getAttribute('data-state')).toBe('active')
    expect(await front.getAttribute('data-state')).toBe('inactive')
    expect(await button.getAttribute('aria-pressed')).toBe('true')
    expect(await link.isVisible()).toBe(true)
    expect(messages).toEqual([])
    await page.close()
  })

  let page: Page

  afterAll(async () => {
    await page?.close()
  })

  test('in the editor, a block selected on its back turns it to the back', async () => {
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath(PATH, 'flip-composition'),
    )
    const front = page.locator('[data-bkc] [data-side="front"]')
    const back = page.locator('[data-bkc] [data-side="back"]')
    const link = page.locator('[data-bkc-child="behind"]')
    await expect.poll(() => link.getAttribute('data-bk-uuid')).toBe(BEHIND)
    expect(await back.getAttribute('data-state')).toBe('inactive')
    expect(await link.isVisible()).toBe(false)

    // As the structure panel does: select, then scroll it into view.
    await selectBlock(page, BEHIND)
    await page.evaluate((uuid) => {
      window.__BLOKKLI__!.app!.eventBus.emit('scrollIntoView', { uuid })
    }, BEHIND)
    await expect.poll(() => back.getAttribute('data-state')).toBe('active')
    expect(await link.isVisible()).toBe(true)

    // Its button still turns it back: only a new selection shows a block.
    await page
      .locator('[data-bkc] [data-part="trigger"]')
      .evaluate((el) => (el as HTMLElement).click())
    await expect.poll(() => front.getAttribute('data-state')).toBe('active')
  })
})
