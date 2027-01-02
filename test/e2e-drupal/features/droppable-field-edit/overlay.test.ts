import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import { doubleClick, nextFrames } from '../../support/blocks'
import { mediaId, mediaLibraryItem, startDrag } from '../../support/dropAreas'
import { droppableList, listedIds } from '../../support/droppable'
import { emitEvent } from '../../support/events'
import { countMutations, nextMutation } from '../../support/mutations'
import { dismissMessages } from '../../support/overlays'
import { settled } from '../../support/pointer'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../support/session'
import { undo } from '../../support/toolbar'

const WIDGET = seedUuid('paragraph', 'editables-widget')
const FIELD = 'field_media_items'

/** The dialog's button with this name: undo, redo, discard. */
function button(page: Page, name: string): Locator {
  return page.locator(`[data-test="droppable-field-edit-${name}"]`)
}

/** An item's place to hold it at, by its position in the dialog. */
function handle(page: Page, index: number): Locator {
  return button(page, 'handle').nth(index)
}

/** The documents that the widget shows. */
function shownIds(page: Page): Promise<(string | null)[]> {
  return page
    .locator('[data-test="widget-media-item"]')
    .evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-test-media-id')),
    )
}

/** The middle of an element. */
async function middle(target: Locator): Promise<{ x: number; y: number }> {
  const box = (await target.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/**
 * The dialog of a field that references several items: remove them, order them,
 * add one, and drag one out. Nothing is stored before the dialog closes.
 *
 * Page lifecycle: one editor page, on the widget with three documents of the
 * page "Editable fields" (content/nodes/editables.yml). Each test leaves the
 * widget's documents as they are.
 */
describe('The dialog of a field with several items', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let guide: string
  let plan: string
  let map: string

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/editable-fields', 'editables'),
    )
    guide = await mediaId(page, 'The guide')
    plan = await mediaId(page, 'The plan')
    map = await mediaId(page, 'The map')
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    await page.mouse.up()
    if (await withApp(page, (app) => app.selection.isDragging.value)) {
      await emitEvent(page, 'dragging:end')
    }
    if (await droppableList(page).isVisible()) {
      if (await button(page, 'discard').isEnabled()) {
        await button(page, 'discard').click()
      } else {
        await page.locator('[data-test="artboard-tooltip-close"]').click()
      }
      await droppableList(page).waitFor({ state: 'detached' })
    }
    await emitEvent(page, 'overlay:close')
    await dismissMessages(page)
  })

  async function open(): Promise<void> {
    await emitEvent(page, 'droppable:open', {
      uuid: WIDGET,
      entityType: 'paragraph',
      fieldName: FIELD,
    })
    await expect.poll(() => listedIds(page)).toEqual([guide, plan, map])
    // It opens with a transition.
    await settled(droppableList(page))
  }

  /** Close the dialog, which stores the change, and undo it. */
  async function expectStored(
    close: () => Promise<void>,
    itemIds: string[],
  ): Promise<void> {
    const updated = nextMutation(page, 'pbUpdateDroppableField')
    await close()
    expect(await updated).toMatchObject({
      paragraphUuid: WIDGET,
      fieldName: FIELD,
      itemIds,
    })
    await droppableList(page).waitFor({ state: 'detached' })
    await expect.poll(() => shownIds(page)).toEqual(itemIds)

    const undone = nextMutation(page, 'pbSetHistoryIndex')
    await undo(page)
    await undone
    await expect.poll(() => shownIds(page)).toEqual([guide, plan, map])
  }

  const closeButton = () =>
    page.locator('[data-test="artboard-tooltip-close"]').click()

  test('a double click opens it with the items of the field, closing it stores nothing', async () => {
    const saves = countMutations(page, 'pbUpdateDroppableField')
    await doubleClick(page, page.locator('[data-test="widget-media-items"]'))
    await expect.poll(() => listedIds(page)).toEqual([guide, plan, map])
    for (const name of ['undo', 'redo', 'discard']) {
      expect(await button(page, name).isDisabled()).toBe(true)
    }
    await closeButton()
    await droppableList(page).waitFor({ state: 'detached' })
    expect(saves()).toBe(0)
  })

  test('an item is removed, and the change is stored when the dialog closes', async () => {
    await open()
    await button(page, 'remove').nth(1).click()
    await expect.poll(() => listedIds(page)).toEqual([guide, map])
    // The page shows it once it's stored.
    expect(await shownIds(page)).toEqual([guide, plan, map])
    await expectStored(closeButton, [guide, map])
  })

  test('undo and redo go through the changes in the dialog', async () => {
    const saves = countMutations(page, 'pbUpdateDroppableField')
    await open()
    await button(page, 'remove').nth(0).click()
    await button(page, 'remove').nth(0).click()
    await expect.poll(() => listedIds(page)).toEqual([map])

    await button(page, 'undo').click()
    await expect.poll(() => listedIds(page)).toEqual([plan, map])
    await page.keyboard.press('Control+z')
    await expect.poll(() => listedIds(page)).toEqual([guide, plan, map])
    expect(await button(page, 'undo').isDisabled()).toBe(true)
    expect(await button(page, 'discard').isDisabled()).toBe(true)

    await button(page, 'redo').click()
    await expect.poll(() => listedIds(page)).toEqual([plan, map])
    await page.keyboard.press('Control+Shift+z')
    await expect.poll(() => listedIds(page)).toEqual([map])
    expect(await button(page, 'redo').isDisabled()).toBe(true)

    // Discard closes the dialog without a change.
    await button(page, 'discard').click()
    await droppableList(page).waitFor({ state: 'detached' })
    expect(await shownIds(page)).toEqual([guide, plan, map])
    expect(saves()).toBe(0)
  })

  test('an item is dragged to another position, a click beside the dialog stores the order', async () => {
    await open()
    const from = await middle(handle(page, 0))
    const last = (await handle(page, 2).boundingBox())!
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x, last.y + last.height - 2, { steps: 5 })
    await page.mouse.up()
    await expect.poll(() => listedIds(page)).toEqual([plan, map, guide])

    // Where it is already: no change.
    const same = await middle(handle(page, 1))
    await page.mouse.move(same.x, same.y)
    await page.mouse.down()
    await page.mouse.move(same.x, same.y + 5, { steps: 2 })
    await page.mouse.up()
    expect(await listedIds(page)).toEqual([plan, map, guide])

    await expectStored(
      () => emitEvent(page, 'window:clickAway'),
      [plan, map, guide],
    )
  })

  /**
   * Drag a media of the library onto the list and drop it below the first
   * item. The button is pressed before, as in the library: pressed on an item,
   * it would move that item.
   */
  async function dropBelowFirst(name: string): Promise<void> {
    const list = (await droppableList(page).boundingBox())!
    await page.mouse.move(list.x + list.width / 2, list.y + list.height + 15)
    await page.mouse.down()
    await startDrag(page, await mediaLibraryItem(page, name))
    const first = (await handle(page, 0).boundingBox())!
    await page.mouse.move(first.x + 50, first.y + first.height - 2, {
      steps: 5,
    })
    // The list shows the places between its items.
    await nextFrames(page)
    await page.mouse.up()
    await expect
      .poll(() => withApp(page, (app) => app.selection.isDragging.value))
      .toBe(false)
  }

  test('a media dragged onto the list is added where it is dropped', async () => {
    await open()
    await button(page, 'remove').nth(1).click()
    await expect.poll(() => listedIds(page)).toEqual([guide, map])

    await dropBelowFirst('The plan')
    await expect.poll(() => listedIds(page)).toEqual([guide, plan, map])
    // The same documents as at the beginning.
    expect(await button(page, 'discard').isDisabled()).toBe(true)
  })

  test('an image is not added: the field takes documents', async () => {
    await open()
    await dropBelowFirst('The lake')
    await nextFrames(page)
    expect(await listedIds(page)).toEqual([guide, plan, map])
  })

  test('the mouse wheel scrolls a long list, not the page, also while a media is dragged over it', async () => {
    await open()
    await dropBelowFirst('The plan')
    await dropBelowFirst('The plan')
    await expect
      .poll(() => listedIds(page))
      .toEqual([guide, plan, plan, plan, map])

    const list = droppableList(page)
    const scrollTop = () => list.evaluate((el) => el.scrollTop)
    const pageOffset = () =>
      withApp(page, (app) => ({ ...app.ui.artboardOffset.value }))
    const { x, y } = await middle(list)
    await page.mouse.move(x, y)
    const before = await pageOffset()

    await page.mouse.wheel(0, 40)
    await expect.poll(scrollTop).toBe(40)

    // The button is pressed outside the list, as in the library.
    const box = (await list.boundingBox())!
    await page.mouse.move(x, box.y + box.height + 15)
    await page.mouse.down()
    await startDrag(page, await mediaLibraryItem(page, 'The guide'))
    await page.mouse.move(x, y, { steps: 5 })
    await page.mouse.wheel(0, 1000)
    await expect
      .poll(() =>
        list.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop),
      )
      .toBeLessThan(1)
    expect(await pageOffset()).toEqual(before)

    // The end of the list is a place to drop it now.
    const last = (await handle(page, 4).boundingBox())!
    await page.mouse.move(x, last.y + last.height - 2, { steps: 5 })
    await nextFrames(page)
    await page.mouse.up()
    await expect
      .poll(() => listedIds(page))
      .toEqual([guide, plan, plan, plan, map, guide])
  })

  /** Hold the first item outside the list until it's a drag to the page. */
  async function dragOut(): Promise<void> {
    const from = await middle(handle(page, 0))
    const list = (await droppableList(page).boundingBox())!
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(list.x + 20, list.y + list.height + 150, { steps: 5 })
    // After half a second.
    await expect
      .poll(() => withApp(page, (app) => app.selection.isDragging.value))
      .toBe(true)
  }

  test('an item held outside the list becomes a drag to the page, back over the list it is ordered again', async () => {
    await open()
    await dragOut()
    // The dialog moves with the page while an item is dragged.
    await settled(droppableList(page))
    const back = await middle(handle(page, 1))
    await page.mouse.move(back.x, back.y, { steps: 5 })
    await expect
      .poll(() => withApp(page, (app) => app.selection.isDragging.value))
      .toBe(false)
    const last = (await handle(page, 2).boundingBox())!
    await page.mouse.move(back.x, last.y + last.height - 2, { steps: 3 })
    await page.mouse.up()
    await expect.poll(() => listedIds(page)).toEqual([plan, map, guide])
  })

  // Last: it adds a paragraph to the page.
  test('an item dropped on the page becomes a paragraph there, and stays in the field', async () => {
    // The page's empty aside, at the right edge: the dialog leaves it free.
    const asideRect = () =>
      withApp(page, (app) => {
        const { element } = app.fields.find(
          app.context.value.entityUuid,
          'field_aside',
        )!
        return element.getBoundingClientRect().toJSON() as DOMRect
      })
    const rect = await asideRect()
    await page.evaluate((rect) => {
      const { eventBus, ui } = window.__BLOKKLI__!.app!
      const { x, y } = ui.artboardOffset.value
      const { width, height } = ui.viewport.value
      eventBus.emit('setArtboardOffset', {
        x: x + width - 80 - rect.right,
        y: y + height / 2 - rect.y,
        immediate: true,
      })
    }, rect)
    await open()
    await dragOut()
    const { x, y, width, height } = await asideRect()
    await page.mouse.move(x + width / 2, y + height / 2, { steps: 12 })
    await nextFrames(page)
    const added = nextMutation(page, 'pbAddEntityReference')
    await page.mouse.up()
    expect(await added).toMatchObject({
      targetId: guide,
      paragraphBundle: 'link',
      hostFieldName: 'field_aside',
    })
    expect(await listedIds(page)).toEqual([guide, plan, map])
    expect(await shownIds(page)).toEqual([guide, plan, map])
  })
})
