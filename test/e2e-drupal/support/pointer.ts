import { expect } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import { withApp } from './session'

// What the real pointer does on the page.

/** What the pointer looks like over the page. */
export function cursor(page: Page): Promise<string> {
  return withApp(page, (app) => app.animation.cursor.value)
}

/**
 * Longer than the editor waits for the second click of a double click (400 ms):
 * the next click on the same text is its own.
 */
export function afterDoubleClickTime(page: Page): Promise<void> {
  return page.waitForTimeout(450)
}

/** A picture of the inside of an element, without its edges. */
export async function inside(page: Page, target: Locator): Promise<string> {
  const box = (await target.boundingBox())!
  const image = await page.screenshot({
    clip: {
      x: box.x + 6,
      y: box.y + 6,
      width: Math.min(box.width, 400) - 12,
      height: Math.min(box.height, 100) - 12,
    },
  })
  return image.toString('base64')
}

/** Wait until an element has stopped moving: the same place twice. */
export async function settled(target: Locator): Promise<void> {
  let last = ''
  await expect
    .poll(async () => {
      const box = JSON.stringify(await target.boundingBox())
      const isSame = box === last
      last = box
      return isSame
    })
    .toBe(true)
}
