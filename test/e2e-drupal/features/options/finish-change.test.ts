import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { nextEvent } from '../../support/events'
import { clickNumberStepper, setupWidget } from '../../support/options'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../support/session'

/**
 * While options change, the actions toolbar stays where it is and the
 * outlines are hidden. The change ends when the pointer leaves the toolbar (a
 * touch: two seconds after it), with `option:finish-change`: the editor then
 * measures again what the options moved, blocks and the fields in them.
 *
 * On the page "Widgets" (content/nodes/widgets.yml), with a widget of its own.
 */
describe('Options — the end of a change', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/widgets', 'widgets'),
    )
    await setupWidget(page, 'field_paragraphs')
  })

  afterAll(async () => {
    await page?.close()
  })

  test('a mouse that leaves the toolbar after changing an option ends the change', async () => {
    const finished = nextEvent(page, 'option:finish-change').then(() => true)
    await clickNumberStepper(page, 'rows', 'inc')
    expect(await withApp(page, (app) => app.ui.isChangingOptions.value)).toBe(
      true,
    )

    // Onto the page, below the toolbar.
    const toolbar = await page
      .locator('[data-test="actions-toolbar"]')
      .boundingBox()
    await page.mouse.move(
      toolbar!.x + toolbar!.width / 2,
      toolbar!.y + toolbar!.height + 200,
    )

    // The toolbar waits 500 ms for the pointer to come back.
    const timeout = new Promise<boolean>((resolve) =>
      setTimeout(() => resolve(false), 2000),
    )
    expect(await Promise.race([finished, timeout])).toBe(true)
    expect(await withApp(page, (app) => app.ui.isChangingOptions.value)).toBe(
      false,
    )
  })
})
