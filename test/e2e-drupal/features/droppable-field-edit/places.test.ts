import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import { doubleClick, pointAt } from '../../support/blocks'
import {
  mediaLibraryItem,
  pointerToCenter,
  searchContentItem,
  startDrag,
  type DragItem,
} from '../../support/dropAreas'
import { droppableList, listedIds } from '../../support/droppable'
import { emitEvent } from '../../support/events'
import { countMutations, nextMutation } from '../../support/mutations'
import { dismissMessages } from '../../support/overlays'
import { afterDoubleClickTime, settled } from '../../support/pointer'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor, withApp } from '../../support/session'
import { pasteFiles } from '../../support/uploads'

function isDragging(page: Page): Promise<boolean> {
  return withApp(page, (app) => app.selection.isDragging.value)
}

async function endDrag(page: Page): Promise<void> {
  if (await isDragging(page)) {
    await emitEvent(page, 'dragging:end')
  }
}

/**
 * A field that takes several values can be shown in several places of a
 * paragraph: each takes drops, and opens the field's dialog where it is.
 *
 * The test widget shows its media in a list that isn't displayed, in the main
 * one, and in another one below its options, far enough away that a dragged
 * card touches only one of them.
 *
 * Page lifecycle: Anna opens the page "Droppable" (content/nodes/droppable.yml),
 * whose widget has no media. The first test adds two, which give the lists the
 * height that the clicks of the next one need.
 */
describe('A field with several values shown in several places', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const WIDGET = seedUuid('paragraph', 'droppable-widget')
  const FIELD = 'field_media_items'
  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/droppable', 'droppable'),
    )
    // The dialog of a place out of view stays at the top of the window: high
    // enough that this isn't right above a place in its middle.
    await page.setViewportSize({ width: 1280, height: 1200 })
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    await endDrag(page)
    await closeDialog()
    await dismissMessages(page)
  })

  const main = () => page.locator('[data-test="widget-media-items"]')
  const again = () => page.locator('[data-test="widget-media-again"]')

  async function closeDialog() {
    if (await droppableList(page).isVisible()) {
      await page.locator('[data-test="artboard-tooltip-close"]').click()
      await droppableList(page).waitFor({ state: 'detached' })
    }
  }

  /** The labels of the media that a place lists. */
  const listed = async (place: Locator) =>
    (await place.locator('li').allTextContents()).map((text) => text.trim())

  /**
   * Drop an item on a place with the real pointer. Not in its middle, which is
   * where the drag starts once the place is centred: the editor ignores a drop
   * that close to the start, or that soon (200 ms) after it.
   */
  async function dropOn(place: Locator, item: DragItem): Promise<void> {
    const { x, y } = await pointAt(page, place)
    await startDrag(page, item)
    await page.mouse.move(x - 150, y, { steps: 5 })
    await page.locator('[data-test="dragging-overlay-label"]').waitFor()
    await page.waitForTimeout(250)
    await page.mouse.down()
    await page.mouse.up()
  }

  // First: it gives the widget its media.
  test('a media dropped on any of the places is added', async () => {
    const guide = await mediaLibraryItem(page, 'The guide')
    const plan = await mediaLibraryItem(page, 'The plan')
    const ids = [guide, plan].map((item) =>
      item.itemType === 'media_library' ? item.mediaId : '',
    )
    const updates = countMutations(page, 'pbUpdateDroppableField')

    let updated = nextMutation(page, 'pbUpdateDroppableField')
    await dropOn(again(), guide)
    expect(await updated).toMatchObject({
      paragraphUuid: WIDGET,
      fieldName: FIELD,
      itemIds: [ids[0]],
    })
    for (const place of [main(), again()]) {
      await expect.poll(() => listed(place)).toEqual(['The guide'])
    }

    updated = nextMutation(page, 'pbUpdateDroppableField')
    await dropOn(main(), plan)
    expect(await updated).toMatchObject({ itemIds: ids })
    for (const place of [main(), again()]) {
      await expect.poll(() => listed(place)).toEqual(['The guide', 'The plan'])
    }
    expect(updates()).toBe(2)
  })

  /** Expect the dialog right above a place, once it lists the media. */
  async function expectAbove(place: Locator): Promise<void> {
    await expect.poll(async () => (await listedIds(page)).length).toBe(2)
    await settled(droppableList(page))
    const dialog = (await droppableList(page).boundingBox())!
    const box = (await place.boundingBox())!
    const gap = box.y - dialog.y - dialog.height
    // Between them are the dialog's buttons.
    expect(gap).toBeGreaterThan(0)
    expect(gap).toBeLessThan(100)
  }

  test('a double click opens the dialog at the place that was clicked', async () => {
    for (const place of [again(), main()]) {
      await doubleClick(page, place)
      await expectAbove(place)
      await closeDialog()
      await afterDoubleClickTime(page)
    }
  })

  test('opened in another way, the dialog is at the first place that is displayed', async () => {
    await pointAt(page, main())
    await emitEvent(page, 'droppable:open', {
      uuid: WIDGET,
      entityType: 'paragraph',
      fieldName: FIELD,
    })
    await expectAbove(main())
  })
})

/**
 * The same with fields that take one value, which a drop replaces: a media from
 * the library or from a file, and the target of a link.
 *
 * No paragraph shows such a field twice, so the test adds a second place to a
 * teaser of the page "Drops" (content/nodes/drops.yml). What a drop on an area
 * does is tested in features/dragging-overlay/drop-languages and
 * features/clipboard/upload.
 *
 * Page lifecycle: one editor page. Nothing is dropped.
 */
describe('A field with one value shown in two places', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const TEASER = seedUuid('paragraph', 'drops-teaser')
  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/news/drops', 'drops'),
    )
    // As a second element with `v-blokkli-droppable` does.
    await page.evaluate((uuid) => {
      const { directive } = window.__BLOKKLI__!.app!
      for (const fieldName of ['field_media', 'field_link']) {
        const place = directive
          .getDroppableElements()
          .find((v) => v.uuid === uuid && v.fieldName === fieldName)!
        place.element.setAttribute('data-test-place', `${fieldName}:first`)
        const second = document.createElement('div')
        second.setAttribute('data-test-place', `${fieldName}:second`)
        second.style.height = '60px'
        place.element.after(second)
        directive.registerDirectiveElement(
          second,
          fieldName,
          { type: place.type, bundle: place.bundle, uuid },
          'droppable',
          false,
        )
      }
    }, TEASER)
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(() => endDrag(page))

  /** The drop areas on the teaser's places, for what is being dragged. */
  function areas(): Promise<{ id: string; place: string | null }[]> {
    return withApp(page, (app) =>
      app.dragdrop
        .getDropAreas([...app.selection.dragItems.value])
        .map((area) => ({
          id: area.id,
          place: area.element.getAttribute('data-test-place'),
        }))
        .filter((area) => area.place),
    )
  }

  const MEDIA_AREAS = [
    { id: `replace-media:${TEASER}:field_media`, place: 'field_media:first' },
    {
      id: `replace-media:${TEASER}:field_media#2`,
      place: 'field_media:second',
    },
  ]

  test('a media of the library can replace the media in each', async () => {
    await startDrag(page, await mediaLibraryItem(page, 'The hills'))
    await expect.poll(areas).toEqual(MEDIA_AREAS)
  })

  test('a file can replace the media in each', async () => {
    await pointerToCenter(page)
    await pasteFiles(page, [{ name: 'new.png', type: 'image/png' }])
    await expect.poll(() => isDragging(page)).toBe(true)
    expect(await areas()).toEqual(MEDIA_AREAS)
  })

  test('a search result can replace the target of the link in each', async () => {
    await startDrag(page, await searchContentItem(page, 'Links'))
    await expect.poll(areas).toEqual([
      {
        id: `replace-search-content:${TEASER}:field_link`,
        place: 'field_link:first',
      },
      {
        id: `replace-search-content:${TEASER}:field_link#2`,
        place: 'field_link:second',
      },
    ])
  })
})
