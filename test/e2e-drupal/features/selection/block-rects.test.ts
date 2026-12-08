import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { MIN_RECT_SIZE } from '../../../../src/runtime/editor/helpers/geometry'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../support/session'

/**
 * The editor keeps the rectangle of every rendered block: the canvas finds the
 * block under the pointer by them and draws the outlines on them. A rectangle
 * is at least MIN_RECT_SIZE wide and tall, so that a block that renders little
 * or nothing can still be pointed at.
 *
 * On the front page (content/nodes/home.yml), which starts with a text and
 * ends with a fragment.
 */

const HOME_EDITOR_PATH = editorPath('/en', 'home')
const TEXT = seedUuid('paragraph', 'home-text')
const FRAGMENT = seedUuid('paragraph', 'home-fragment')

describe('Block rectangles', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', HOME_EDITOR_PATH)
  })

  afterAll(async () => {
    await page.close()
  })

  test('a block that shrinks below the minimum keeps a rectangle of the minimum size', async () => {
    const height = await page.evaluate(async (uuid) => {
      const app = window.__BLOKKLI__!.app!
      const el = app.dom.registeredBlocks.value[uuid]!
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve))
      // As if its content got smaller: the ResizeObserver reports the size.
      el.style.height = '10px'
      el.style.overflow = 'hidden'
      await frame()
      await frame()
      const height = app.dom.getBlockRect(uuid)?.height
      el.style.height = ''
      el.style.overflow = ''
      return height
    }, TEXT)

    expect(height).toBe(MIN_RECT_SIZE)
  })

  test('a block that another one pushes down keeps up its rectangle', async () => {
    // The editor measures every block 500 ms after the first render and
    // 300 ms after each state reload: neither may fall into this test.
    await expect
      .poll(() => withApp(page, (app) => app.dom.isReady.value))
      .toBe(true)
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const bus = window.__BLOKKLI__!.app!.eventBus
          let last = performance.now()
          const onReload = () => (last = performance.now())
          bus.on('state:reloaded', onReload)
          const check = window.setInterval(() => {
            if (performance.now() - last < 400) return
            window.clearInterval(check)
            bus.off('state:reloaded', onReload)
            resolve()
          }, 50)
        }),
    )
    const moved = await page.evaluate(
      async ({ text, below }) => {
        const app = window.__BLOKKLI__!.app!
        const frame = () =>
          new Promise((resolve) => requestAnimationFrame(resolve))
        const before = app.dom.getBlockRect(below, true)!.y
        // As if content in the text loaded late: the text grows, the
        // fragment at the end moves down at its size. Only the text's resize
        // tells the editor: the fragment is below the area the
        // IntersectionObserver watches, before and after.
        const grown = document.createElement('div')
        grown.style.height = '120px'
        app.dom.registeredBlocks.value[text]!.append(grown)
        await frame()
        await frame()
        const stored = app.dom.getBlockRect(below)!.y
        const element = app.dom.registeredBlocks.value[below]!
        const actual = app.ui.getAbsoluteElementRect(element).y
        grown.remove()
        return {
          stored: Math.round(stored - before),
          actual: Math.round(actual - before),
        }
      },
      { text: TEXT, below: FRAGMENT },
    )

    expect(moved).toEqual({ stored: 120, actual: 120 })
  })
})
