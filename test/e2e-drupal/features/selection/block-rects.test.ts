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

/** The text grown by 120 px, and the fragment moved down as far. */
const GROWN = {
  height: { stored: 120, actual: 120 },
  moved: { stored: 120, actual: 120 },
}

/**
 * Grows the text by 120 px, by a child or by its padding, and returns how far
 * the editor's rectangles and the elements changed two frames later: the
 * text's height, and where the fragment at the end is. The fragment moves at
 * its own size, and only the text's resize tells the editor: the fragment is
 * below the area the IntersectionObserver watches, before and after.
 */
async function growText(page: Page, by: 'child' | 'padding') {
  // The editor measures every block 500 ms after the first render and 300 ms
  // after each state reload: neither may fall into the two frames.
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
  return page.evaluate(
    async ({ text, fragment, by }) => {
      const app = window.__BLOKKLI__!.app!
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve))
      const textElement = app.dom.registeredBlocks.value[text]!
      const fragmentElement = app.dom.registeredBlocks.value[fragment]!
      const height = app.dom.getBlockRect(text, true)!.height
      const y = app.dom.getBlockRect(fragment, true)!.y
      const child = document.createElement('div')
      if (by === 'child') {
        child.style.height = '120px'
        textElement.append(child)
      } else {
        textElement.style.paddingBottom = '120px'
      }
      await frame()
      await frame()
      const changed = {
        height: {
          stored: Math.round(app.dom.getBlockRect(text)!.height - height),
          actual: Math.round(
            app.ui.getAbsoluteElementRect(textElement).height - height,
          ),
        },
        moved: {
          stored: Math.round(app.dom.getBlockRect(fragment)!.y - y),
          actual: Math.round(
            app.ui.getAbsoluteElementRect(fragmentElement).y - y,
          ),
        },
      }
      child.remove()
      textElement.style.paddingBottom = ''
      return changed
    },
    { text: TEXT, fragment: FRAGMENT, by },
  )
}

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
    // As if content in the text loaded late.
    expect(await growText(page, 'child')).toEqual(GROWN)
  })

  test('a block whose padding grows keeps up its rectangle, and so do the blocks after it', async () => {
    expect(await growText(page, 'padding')).toEqual(GROWN)
  })
})
