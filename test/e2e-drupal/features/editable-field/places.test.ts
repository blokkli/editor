import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import type { BatchRewriteResult } from '../../../../src/modules/agent/runtime/app/tools/update_text_fields/index'
import { runComponentTool } from '../../support/agent'
import { doubleClick, pointAt, selectBlock } from '../../support/blocks'
import { commandIds } from '../../support/commands'
import { applyDiff, cancelDiff, editDiff } from '../../support/diff'
import {
  discardEditable,
  editableElement,
  editableFrame,
  editableOverlay,
  openEditableField,
  plaintextEditor,
  saveByClickAway,
  setFrameValue,
} from '../../support/editable'
import { emitEvent } from '../../support/events'
import { fragmentText } from '../../support/fragments'
import { nextMutation } from '../../support/mutations'
import { afterDoubleClickTime, cursor, inside } from '../../support/pointer'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'
import { undo } from '../../support/toolbar'

const FRAGMENT = seedUuid('paragraph', 'repeated-texts')
const TITLE = fragmentText('title')
const INTRO = fragmentText('intro')
const STORED_TITLE = 'A stored title'
const STORED_INTRO = '<p>A <strong>stored</strong> intro</p>'

/** The title's places, in the order of the document. */
const PLACES = ['hidden', 'left', 'right', 'component']

/** Propose new texts, as the agent does; `done` ends with the approval. */
async function propose(
  page: Page,
  updates: { uuid: string; fieldName: string; value: string }[],
): Promise<{ done: Promise<BatchRewriteResult> }> {
  const done = runComponentTool<BatchRewriteResult>(
    page,
    'update_text_fields',
    { updates },
  )
  await page
    .locator('[data-test="diff-approval-apply"]')
    .waitFor({ state: 'visible' })
  // In an object: awaiting a promise would wait for its end.
  return { done }
}

/** Close what a failed test left open. */
async function closeAll(page: Page) {
  const cancel = page.locator('[data-test="diff-approval-cancel"]')
  if (await cancel.isVisible()) {
    await cancel.click()
    await cancel.waitFor({ state: 'detached' })
  }
  if (await editableOverlay(page).isVisible()) {
    await saveByClickAway(page)
    await editableOverlay(page).waitFor({ state: 'detached' })
  }
}

/**
 * A text can be shown in several places of a paragraph: it can be edited in each
 * of them, and each shows what an editor types and what is proposed.
 *
 * The test fragment `repeated_texts` (content/nodes/repeated-texts.yml) shows
 * its title four times: in an element that isn't displayed, in two next to each
 * other, and further down with `<BlokkliEditable>`; and its rich text twice.
 *
 * Page lifecycle: one editor page with the `test-cases` sidebar open. Each test
 * leaves the texts as they are stored in the fixture.
 */
describe('A text shown in several places', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/repeated-texts', 'repeated-texts'),
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    await closeAll(page)
    await page.mouse.move(1, 1)
    await emitEvent(page, 'select:unselect')
  })

  function title(place: string): Locator {
    return page.locator(
      `[data-test="repeated-title"][data-test-place="${place}"]`,
    )
  }

  function titles(): Promise<string[]> {
    return page
      .locator('[data-test="repeated-title"]')
      .evaluateAll((elements) =>
        elements.map((el) => el.textContent?.trim() ?? ''),
      )
  }

  function intros(): Promise<string[]> {
    return page
      .locator('[data-test="repeated-intro"]')
      .evaluateAll((elements) => elements.map((el) => el.innerHTML.trim()))
  }

  const everyTitle = (text: string) => PLACES.map(() => text)

  /** Undo the change, and wait for the fixture's texts. */
  async function undoToStored() {
    const undone = nextMutation(page, 'pbSetHistoryIndex')
    await undo(page)
    await undone
    await expect.poll(titles).toEqual(everyTitle(STORED_TITLE))
    await expect.poll(intros).toEqual([STORED_INTRO, STORED_INTRO])
  }

  const middle = async (target: Locator): Promise<number> => {
    const box = (await target.boundingBox())!
    return box.x + box.width / 2
  }

  test('the pointer highlights the place that it is on, and no other', async () => {
    for (const [place, other] of [
      ['left', 'right'],
      ['right', 'left'],
    ] as const) {
      const { x, y } = await pointAt(page, title(place))
      await page.mouse.move(1, 1)
      await expect.poll(() => cursor(page)).not.toBe('text')
      const plain = {
        here: await inside(page, title(place)),
        there: await inside(page, title(other)),
      }
      await page.mouse.move(x, y)
      await expect.poll(() => cursor(page)).toBe('text')
      await expect
        .poll(async () => (await inside(page, title(place))) === plain.here)
        .toBe(false)
      expect((await inside(page, title(other))) === plain.there).toBe(true)
    }
  })

  test('a double click opens the text at the place that was clicked', async () => {
    for (const place of ['left', 'component', 'right']) {
      await doubleClick(page, title(place))
      await plaintextEditor(page).waitFor({ state: 'visible' })
      expect(await plaintextEditor(page).inputValue()).toBe(STORED_TITLE)
      // The editor is right above the place.
      await expect
        .poll(async () => {
          const editor = (await editableOverlay(page).boundingBox())!
          const box = (await title(place).boundingBox())!
          const gap = box.y - editor.y - editor.height
          return gap > 0 && gap < 40
        })
        .toBe(true)
      await saveByClickAway(page)
      await editableOverlay(page).waitFor({ state: 'detached' })
      await afterDoubleClickTime(page)
    }
  })

  test('every place shows what an editor types, and the stored text once discarded', async () => {
    await openEditableField(page, TITLE, FRAGMENT)
    await plaintextEditor(page).fill('Typed words')
    await expect.poll(titles).toEqual(everyTitle('Typed words'))
    await discardEditable(page)
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(titles).toEqual(everyTitle(STORED_TITLE))
  })

  test('every place shows the text once stored, and the previous one after an undo', async () => {
    await openEditableField(page, TITLE, FRAGMENT)
    await plaintextEditor(page).fill('A changed title')
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.keyboard.press('Enter')
    expect(await stored).toMatchObject({
      uuid: FRAGMENT,
      fieldName: TITLE,
      value: 'A changed title',
    })
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(titles).toEqual(everyTitle('A changed title'))
    await undoToStored()
  })

  test('a rich text changes in every place', async () => {
    await openEditableField(page, INTRO, FRAGMENT)
    await editableFrame(page)
    await setFrameValue(page, '<p>An <em>edited</em> intro</p>')
    const edited = '<p>An <em>edited</em> intro</p>'
    // A round trip to Drupal's text format.
    await expect.poll(intros).toEqual([edited, edited])
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await saveByClickAway(page)
    await stored
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(intros).toEqual([edited, edited])
    await undoToStored()
  })

  test('a proposal shows in every place, with one decision, and cancelling brings every place back', async () => {
    const { done } = await propose(page, [
      { uuid: FRAGMENT, fieldName: TITLE, value: 'A proposed title' },
      { uuid: FRAGMENT, fieldName: INTRO, value: '<p>A proposed intro</p>' },
    ])
    for (const place of PLACES) {
      await expect
        .poll(() => title(place).locator('ins').allTextContents())
        .toEqual(['proposed'])
    }
    const marked = page.locator('[data-test="repeated-intro"]:has(ins)')
    await expect.poll(() => marked.count()).toBe(2)

    // Each text is one decision. Its frame is on the first place that is
    // displayed.
    const frames = page.locator('[data-test="diff-approval-highlight-item"]')
    expect(await frames.count()).toBe(2)
    await expect
      .poll(async () =>
        Math.abs(
          (await middle(frames.first())) - (await middle(title('left'))),
        ),
      )
      .toBeLessThan(3)

    await cancelDiff(page)
    await done
    await expect.poll(titles).toEqual(everyTitle(STORED_TITLE))
    await expect.poll(intros).toEqual([STORED_INTRO, STORED_INTRO])
    expect(await page.locator('[data-bk-diff-active]').count()).toBe(0)
  })

  test('a proposal that is revised and applied is stored, and every place shows it', async () => {
    const { done } = await propose(page, [
      { uuid: FRAGMENT, fieldName: TITLE, value: 'A proposed title' },
    ])
    await editDiff(page)
    await plaintextEditor(page).fill('A revised title')
    await expect.poll(titles).toEqual(everyTitle('A revised title'))
    await page.keyboard.press('Enter')
    await editableOverlay(page).waitFor({ state: 'detached' })
    for (const place of PLACES) {
      await expect
        .poll(() => title(place).locator('ins').allTextContents())
        .toEqual(['revised'])
    }

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await stored).items).toEqual([
      { uuid: FRAGMENT, name: TITLE, value: 'A revised title' },
    ])
    await done
    await expect.poll(titles).toEqual(everyTitle('A revised title'))
    await undoToStored()
  })

  test('the commands of the block offer each text once', async () => {
    await selectBlock(page, FRAGMENT)
    const forTexts = async () =>
      (await commandIds(page)).filter((id) =>
        id.startsWith('feature:editable:edit:'),
      )
    await expect
      .poll(async () => (await forTexts()).sort())
      .toEqual([
        `feature:editable:edit:${FRAGMENT}:${INTRO}`,
        `feature:editable:edit:${FRAGMENT}:${TITLE}`,
      ])
  })

  test('a place that goes and comes back leaves the text editable', async () => {
    const toggle = () =>
      page
        .locator('[data-test="repeated-toggle"]')
        .evaluate((el) => (el as HTMLElement).click())
    // The last place first: the text stays editable in the others.
    await toggle()
    await title('right').waitFor({ state: 'detached' })
    await openEditableField(page, TITLE, FRAGMENT)
    await plaintextEditor(page).fill('Without one')
    await expect
      .poll(titles)
      .toEqual(['Without one', 'Without one', 'Without one'])
    await discardEditable(page)
    await editableOverlay(page).waitFor({ state: 'detached' })

    await toggle()
    await title('right').waitFor({ state: 'visible' })
    await openEditableField(page, TITLE, FRAGMENT)
    await plaintextEditor(page).fill('With all')
    await expect.poll(titles).toEqual(everyTitle('With all'))
    await discardEditable(page)
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(titles).toEqual(everyTitle(STORED_TITLE))
  })
})

/**
 * The same with a field that is mapped to a prop: Vue renders its places. A
 * proposal's marks are written into them, and what Vue rendered comes back
 * afterwards, or the places would no longer change.
 *
 * The widget with a link (content/nodes/widgets.yml) shows its title twice.
 */
describe('A mapped field shown in several places', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const WIDGET = seedUuid('paragraph', 'widgets-link')
  const STORED = 'Widget with a link'
  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/widgets', 'widgets'),
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(() => closeAll(page))

  test('both show a proposal, and go on showing what an editor types', async () => {
    const places = editableElement(page, WIDGET, 'field_title')
    const texts = async () =>
      (await places.allTextContents()).map((text) => text.trim())
    expect(await texts()).toEqual([STORED, STORED])

    const { done } = await propose(page, [
      { uuid: WIDGET, fieldName: 'field_title', value: 'A proposed widget' },
    ])
    await expect.poll(() => places.locator('ins').count()).toBeGreaterThan(1)
    expect(await places.nth(0).locator('ins').count()).toBe(
      await places.nth(1).locator('ins').count(),
    )
    await cancelDiff(page)
    await done
    await expect.poll(texts).toEqual([STORED, STORED])

    await openEditableField(page, 'field_title', WIDGET)
    await plaintextEditor(page).fill('Typed after it')
    await expect.poll(texts).toEqual(['Typed after it', 'Typed after it'])
    await discardEditable(page)
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect.poll(texts).toEqual([STORED, STORED])
  })
})
