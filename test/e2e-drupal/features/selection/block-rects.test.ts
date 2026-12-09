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
 * or nothing can still be pointed at. It keeps one of each field on screen that
 * takes an inline edit or a drop too: a click opens the field under the
 * pointer.
 *
 * On the front page (content/nodes/home.yml), which starts with a text and
 * ends with a fragment.
 */

const HOME_EDITOR_PATH = editorPath('/en', 'home')
const TEXT = seedUuid('paragraph', 'home-text')
const FRAGMENT = seedUuid('paragraph', 'home-fragment')

/** How far the text, its field and the fragment changed. */
interface Changed {
  textHeight: number
  textY: number
  fieldY: number
  fragmentY: number
}

/** The same change in the editor's rectangles and in the elements. */
function both(changed: Changed) {
  return { stored: changed, actual: changed }
}

/**
 * Adds 120 px to the text, by a child before its content, by its padding or by
 * a margin above it, and returns how far the editor's rectangles and the
 * elements changed two frames later: the text's height and position, the
 * position of its field (`field_text`), and the position of the fragment at
 * the end. Both move at their own size, the field on screen and the fragment
 * below the area the IntersectionObserver watches, before and after: only a
 * resize can tell the editor, the text's or, for the margin, the page's.
 */
async function changeText(page: Page, by: 'child' | 'padding' | 'margin') {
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
      const field = app.directive
        .getEditablesForBlock(text)
        .find((field) => field.fieldName === 'field_text')!
      const fieldElement = app.directive.findEditableElement(
        field.fieldName,
        field,
      )!
      const fieldRect = () =>
        app.directive
          .getVisible('editable')
          .find((rect) => 'key' in rect && rect.key === field.key)!
      // Copies: the editor updates its rectangles in place.
      const before = {
        text: { ...app.dom.getBlockRect(text, true)! },
        field: { ...fieldRect() },
        fragment: { ...app.dom.getBlockRect(fragment, true)! },
      }
      const child = document.createElement('div')
      if (by === 'child') {
        child.style.height = '120px'
        textElement.prepend(child)
      } else if (by === 'padding') {
        textElement.style.paddingBottom = '120px'
      } else {
        textElement.style.marginTop = '120px'
      }
      await frame()
      await frame()
      const changed = (
        textRect: { height: number; y: number },
        fieldRect: { y: number },
        fragmentRect: { y: number },
      ): Changed => ({
        textHeight: Math.round(textRect.height - before.text.height),
        textY: Math.round(textRect.y - before.text.y),
        fieldY: Math.round(fieldRect.y - before.field.y),
        fragmentY: Math.round(fragmentRect.y - before.fragment.y),
      })
      const result = {
        stored: changed(
          app.dom.getBlockRect(text)!,
          fieldRect(),
          app.dom.getBlockRect(fragment)!,
        ),
        actual: changed(
          app.ui.getAbsoluteElementRect(textElement),
          app.ui.getAbsoluteElementRect(fieldElement),
          app.ui.getAbsoluteElementRect(fragmentElement),
        ),
      }
      child.remove()
      textElement.style.paddingBottom = ''
      textElement.style.marginTop = ''
      return result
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

  test('a block whose content grows keeps up its rectangle, and so do the field it moves and the blocks after it', async () => {
    // As if content in the text loaded late.
    expect(await changeText(page, 'child')).toEqual(
      both({ textHeight: 120, textY: 0, fieldY: 120, fragmentY: 120 }),
    )
  })

  test('a block whose padding grows keeps up its rectangle, and so do the blocks after it', async () => {
    expect(await changeText(page, 'padding')).toEqual(
      both({ textHeight: 120, textY: 0, fieldY: 0, fragmentY: 120 }),
    )
  })

  test('a block whose margin grows keeps up its rectangle, and so do its field and the blocks after it', async () => {
    // As if a spacing option changed: the block's own box stays as it is.
    expect(await changeText(page, 'margin')).toEqual(
      both({ textHeight: 0, textY: 120, fieldY: 120, fragmentY: 120 }),
    )
  })
})
