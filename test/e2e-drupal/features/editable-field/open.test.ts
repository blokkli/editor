import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import {
  doubleClick,
  nextFrames,
  pointAt,
  selectBlock,
  selectBlocks,
} from '../../support/blocks'
import { commandIds, runCommand } from '../../support/commands'
import { droppableList } from '../../support/droppable'
import {
  discardEditable,
  editableElement,
  editableFrame,
  editableOverlay,
  editableText,
  frameSrc,
  openEditableField,
  pageEditableElement,
  plaintextEditor,
  saveByClickAway,
  storedFieldValue,
  waitForEditableText,
} from '../../support/editable'
import { emitEvent, nextEvent } from '../../support/events'
import { countMutations, nextMutation } from '../../support/mutations'
import { closeFormOverlay, formOverlay } from '../../support/overlays'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { selectedUuids } from '../../support/selection'
import {
  editorPath,
  getHostContext,
  openEditor,
  withApp,
} from '../../support/session'
import { undo } from '../../support/toolbar'
import type { EntityContext } from '../../../../src/runtime/types'

const PATH = editorPath('/en/editable-fields', 'editables')

// The paragraphs of the page "Editable fields" (content/nodes/editables.yml).
const TITLE = seedUuid('paragraph', 'editables-title')
const TEXT = seedUuid('paragraph', 'editables-text')
const WIDGET = seedUuid('paragraph', 'editables-widget')
const LAST = seedUuid('paragraph', 'editables-last')

/** The widget's documents: a field that takes several values. */
function documents(page: Page): Locator {
  return page.locator('[data-test="widget-media-items"]')
}

/** What the pointer looks like over the page. */
function cursor(page: Page): Promise<string> {
  return withApp(page, (app) => app.animation.cursor.value)
}

/** Leave the editor of a plain text with Escape, once it has the focus. */
async function escape(page: Page): Promise<void> {
  await expect
    .poll(() =>
      plaintextEditor(page).evaluate((el) => el === document.activeElement),
    )
    .toBe(true)
  await page.keyboard.press('Escape')
  await editableOverlay(page).waitFor({ state: 'detached' })
}

/**
 * Longer than the editor waits for the second click of a double click (400 ms):
 * the next click on the same text is its own.
 */
function afterDoubleClickTime(page: Page): Promise<void> {
  return page.waitForTimeout(450)
}

/** A picture of the inside of an element, without its edges. */
async function inside(page: Page, target: Locator): Promise<string> {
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

/**
 * How a user gets to a field: they point at it, double-click it, or pick it in
 * the palette. The editor's canvas lies over the page, so it finds the field
 * under the pointer by the rectangles of the elements with a directive.
 *
 * Page lifecycle: Anna owns the page "Editable fields", Lea has it open too,
 * read-only. `afterEach` closes what a test opened, takes the pointer off the
 * page and deselects.
 */
describe('Opening a field', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let host: EntityContext

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', PATH)
    host = await getHostContext(page)
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    if (
      (await editableOverlay(page).isVisible()) ||
      (await droppableList(page).isVisible())
    ) {
      await saveByClickAway(page)
      await editableOverlay(page).waitFor({ state: 'detached' })
      await droppableList(page).waitFor({ state: 'detached' })
    }
    await emitEvent(page, 'overlay:close')
    await page.mouse.move(1, 1)
    await emitEvent(page, 'select:unselect')
  })

  const block = (uuid: string, bundle: string): EntityContext => ({
    type: 'paragraph',
    bundle,
    uuid,
  })

  test('the text under the pointer is highlighted, no other one', async () => {
    const title = editableElement(page, TITLE, 'field_title')
    const text = editableElement(page, TEXT, 'field_text')
    const { x, y } = await pointAt(page, title)
    await page.mouse.move(1, 1)
    await expect.poll(() => cursor(page)).not.toBe('text')
    const plain = {
      title: await inside(page, title),
      text: await inside(page, text),
    }

    await page.mouse.move(x, y)
    await expect.poll(() => cursor(page)).toBe('text')
    await expect.poll(() => inside(page, title)).not.toBe(plain.title)
    expect(await inside(page, text)).toBe(plain.text)

    // With Ctrl held, the pointer means the block.
    await page.keyboard.down('Control')
    await page.mouse.move(x + 1, y)
    await expect.poll(() => cursor(page)).not.toBe('text')
    await expect.poll(() => inside(page, title)).toBe(plain.title)
    await page.keyboard.up('Control')

    const other = (await text.boundingBox())!
    await page.mouse.move(other.x + other.width / 2, other.y + other.height / 2)
    await expect.poll(() => inside(page, text)).not.toBe(plain.text)
    expect(await inside(page, title)).toBe(plain.title)
  })

  test("a field of the page and a widget's documents are highlighted too", async () => {
    for (const target of [
      pageEditableElement(page, 'field_lead'),
      documents(page),
    ]) {
      const { x, y } = await pointAt(page, target)
      await page.mouse.move(1, 1)
      await expect.poll(() => cursor(page)).not.toBe('text')
      const plain = await inside(page, target)
      await page.mouse.move(x, y)
      await expect.poll(() => cursor(page)).toBe('text')
      await expect.poll(() => inside(page, target)).not.toBe(plain)
    }
  })

  test('a click selects the block, a double click opens its text', async () => {
    const title = editableElement(page, TITLE, 'field_title')
    const { x, y } = await pointAt(page, title)
    await page.mouse.click(x, y)
    await expect.poll(() => selectedUuids(page)).toEqual([TITLE])
    expect(await editableOverlay(page).count()).toBe(0)
    await afterDoubleClickTime(page)

    await doubleClick(page, title)
    const editor = plaintextEditor(page)
    await editor.waitFor({ state: 'visible' })
    expect(await editor.inputValue()).toBe('The first title')
    await expect
      .poll(() => editor.evaluate((el) => el === document.activeElement))
      .toBe(true)

    // What's typed shows where the text is.
    await editor.fill('An edited title')
    await waitForEditableText(
      page,
      'field_title',
      block(TITLE, 'title'),
      'An edited title',
    )
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.keyboard.press('Enter')
    expect(await stored).toMatchObject({
      uuid: TITLE,
      fieldName: 'field_title',
      value: 'An edited title',
    })
    await expect
      .poll(() => storedFieldValue(page, TITLE, 'field_title'))
      .toBe('An edited title')
  })

  test('Escape in the editor of a plain text discards the change', async () => {
    const saves = countMutations(page, 'pbUpdateFieldValue')
    const before = await editableText(page, 'field_title', block(LAST, 'title'))
    await doubleClick(page, editableElement(page, LAST, 'field_title'))
    await plaintextEditor(page).fill('Never stored')
    await waitForEditableText(
      page,
      'field_title',
      block(LAST, 'title'),
      'Never stored',
    )
    await escape(page)
    await waitForEditableText(page, 'field_title', block(LAST, 'title'), before)
    expect(saves()).toBe(0)
  })

  test("a double click on a rich text opens Drupal's frame for it", async () => {
    await doubleClick(page, editableElement(page, TEXT, 'field_text'))
    await editableFrame(page)
    expect(await frameSrc(page)).toContain(
      `/edit/rich_text/field_text/${TEXT}?`,
    )
  })

  test("a double click on the page's title and lead opens those", async () => {
    await doubleClick(page, pageEditableElement(page, 'title'))
    await plaintextEditor(page).waitFor({ state: 'visible' })
    expect(await plaintextEditor(page).inputValue()).toBe('Editable fields')
    await escape(page)

    const saves = countMutations(page, 'pbUpdateHostEntityFieldValue')
    const lead = pageEditableElement(page, 'field_lead')
    await doubleClick(page, lead)
    await plaintextEditor(page).waitFor({ state: 'visible' })
    expect(await plaintextEditor(page).inputValue()).toBe(
      'The lead of the page.',
    )

    // Discarded, it shows what it was.
    await plaintextEditor(page).fill('Never stored')
    await waitForEditableText(page, 'field_lead', host, 'Never stored')
    await discardEditable(page)
    await waitForEditableText(page, 'field_lead', host, 'The lead of the page.')
    expect(saves()).toBe(0)

    // Stored, and back after an undo.
    await afterDoubleClickTime(page)
    await doubleClick(page, lead)
    await plaintextEditor(page).fill('An edited lead')
    const stored = nextMutation(page, 'pbUpdateHostEntityFieldValue')
    await page.keyboard.press('Enter')
    expect(await stored).toMatchObject({
      fieldName: 'field_lead',
      value: 'An edited lead',
    })
    await editableOverlay(page).waitFor({ state: 'detached' })
    await waitForEditableText(page, 'field_lead', host, 'An edited lead')
    const undone = nextMutation(page, 'pbSetHistoryIndex')
    await undo(page)
    await undone
    await waitForEditableText(page, 'field_lead', host, 'The lead of the page.')
  })

  test("a double click on a widget's documents opens their dialog", async () => {
    await doubleClick(page, documents(page))
    await droppableList(page).waitFor({ state: 'visible' })
    expect(await editableOverlay(page).count()).toBe(0)
  })

  test("with Ctrl held, a double click opens the block's form", async () => {
    const { x, y } = await pointAt(
      page,
      editableElement(page, TEXT, 'field_text'),
    )
    const edited = nextEvent(page, 'item:edit')
    await page.keyboard.down('Control')
    await page.mouse.dblclick(x, y)
    await page.keyboard.up('Control')
    expect((await edited).uuid).toBe(TEXT)
    expect(await editableOverlay(page).count()).toBe(0)
    await formOverlay(page, 'edit-form').waitFor({ state: 'visible' })
    await closeFormOverlay(page, 'edit-form')
  })

  test('a click beside the open text saves it, and selects nothing', async () => {
    const title = editableElement(page, LAST, 'field_title')
    await doubleClick(page, title)
    await plaintextEditor(page).fill('Saved by a click')
    // On the widget above it.
    const widget = page.locator(`[data-bk-uuid="${WIDGET}"]`)
    const box = (await widget.boundingBox())!
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.mouse.click(box.x + box.width - 10, box.y + box.height - 10)
    expect(await stored).toMatchObject({
      uuid: LAST,
      value: 'Saved by a click',
    })
    await editableOverlay(page).waitFor({ state: 'detached' })
    expect(await selectedUuids(page)).not.toContain(WIDGET)

    // The same click selects the widget when no text is open.
    await afterDoubleClickTime(page)
    await page.mouse.click(box.x + box.width - 10, box.y + box.height - 10)
    await expect.poll(() => selectedUuids(page)).toEqual([WIDGET])
  })

  test('after a text above it grew, a double click still finds the text', async () => {
    const height = async () =>
      (await editableElement(page, TITLE, 'field_title').boundingBox())!.height
    const before = await height()
    await openEditableField(page, 'field_title', TITLE)
    await plaintextEditor(page).fill('A much longer title. '.repeat(11).trim())
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.keyboard.press('Enter')
    await stored
    await editableOverlay(page).waitFor({ state: 'detached' })
    expect(await height()).toBeGreaterThan(before * 2)

    await doubleClick(page, editableElement(page, LAST, 'field_title'))
    await plaintextEditor(page).waitFor({ state: 'visible' })
    expect(await plaintextEditor(page).inputValue()).toBe('Saved by a click')
  })

  test('the selected block has a command for each of its fields', async () => {
    const forFields = async () =>
      (await commandIds(page)).filter(
        (id) =>
          id.startsWith('feature:editable:edit:') ||
          id.startsWith('feature:droppable-field:edit:'),
      )
    expect(await forFields()).toEqual([])

    await selectBlock(page, WIDGET)
    // Its lead has no element, its link no title: neither opens on the page.
    // Its links aren't references.
    const title = `feature:editable:edit:${WIDGET}:field_title`
    const media = `feature:droppable-field:edit:${WIDGET}:field_media_items`
    await expect
      .poll(async () => (await forFields()).sort())
      .toEqual([title, media].sort())

    await runCommand(page, title)
    await plaintextEditor(page).waitFor({ state: 'visible' })
    expect(await plaintextEditor(page).inputValue()).toBe(
      'Widget with documents',
    )
    await escape(page)

    await runCommand(page, media)
    await droppableList(page).waitFor({ state: 'visible' })
    await saveByClickAway(page)
    await droppableList(page).waitFor({ state: 'detached' })

    // Several blocks: the commands of their texts.
    await selectBlocks(page, [TITLE, LAST])
    await expect
      .poll(async () => (await forFields()).sort())
      .toEqual(
        [
          `feature:editable:edit:${TITLE}:field_title`,
          `feature:editable:edit:${LAST}:field_title`,
        ].sort(),
      )
  })

  test('in a read-only editor, no field is highlighted, and a double click opens none', async () => {
    const lea = await openEditor(sandbox, 'Lea Steiner', PATH)
    try {
      expect(await withApp(lea, (app) => app.state.canEdit.value)).toBe(false)
      // Counts the clicks that the canvas got.
      await withApp(lea, (app) => {
        document.body.dataset.testClicks = '0'
        app.eventBus.on('mouse:up', () => {
          const clicks = Number(document.body.dataset.testClicks)
          document.body.dataset.testClicks = String(clicks + 1)
        })
      })
      const targets = [
        pageEditableElement(lea, 'field_lead'),
        editableElement(lea, LAST, 'field_title'),
        documents(lea),
      ]
      // The pointer marks none of them either.
      for (const target of targets) {
        const { x, y } = await pointAt(lea, target)
        await lea.mouse.move(1, 1)
        await nextFrames(lea)
        const plain = await inside(lea, target)
        await lea.mouse.move(x, y)
        await nextFrames(lea)
        expect((await inside(lea, target)) === plain).toBe(true)
      }
      for (const [i, target] of targets.entries()) {
        await doubleClick(lea, target)
        await expect
          .poll(() => lea.evaluate(() => document.body.dataset.testClicks))
          .toBe(String((i + 1) * 2))
        await nextFrames(lea)
        expect(await cursor(lea)).not.toBe('text')
        expect(await editableOverlay(lea).count()).toBe(0)
        expect(await droppableList(lea).count()).toBe(0)
      }
    } finally {
      await lea.close()
    }
  })
})
