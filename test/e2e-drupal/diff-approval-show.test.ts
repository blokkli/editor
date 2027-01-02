import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import { compositionText } from './support/composition'
import {
  applyDiff,
  cancelDiff,
  cancelLeftoverDiff,
  currentDiffRow,
  diffGroup,
  diffPanel,
  diffRows,
  runFieldsDiffApproval,
} from './support/diff'
import { storedFieldValue } from './support/editable'
import { emitEvent } from './support/events'
import { registeredAs, show } from './support/pager'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from './support/sandbox'
import { editorPath, openEditor, withApp } from './support/session'
import { openSidebar } from './support/sidebar'

// The page "Pager" (content/nodes/pager.yml): its first gallery is a slider of
// three images. While editing, the field shows one of them.
const IMAGE_1 = seedUuid('paragraph', 'pager-image-1')
const IMAGE_2 = seedUuid('paragraph', 'pager-image-2')
const IMAGE_3 = seedUuid('paragraph', 'pager-image-3')

// The page "Story" (content/nodes/story.yml): the first story's slot renders
// the section it shows (`proxy-mode="slot"`). Its second section, an
// accordion, holds a gallery that is a slider again.
const STORY_TEASER = seedUuid('paragraph', 'story-teaser')
const STORY_ACCORDION = seedUuid('paragraph', 'story-accordion')
const STORY_IMAGE_2 = seedUuid('paragraph', 'story-accordion-image-2')

// The page "Flip composition": the link on the back of the site's own <Flip>.
const FLIP_LINK = seedUuid('paragraph', 'flip-behind')

// The page "Hidden composition": a text in its second tab and one in its
// dialog.
const HIDDEN = seedUuid('paragraph', 'hidden-composition')

/**
 * A change that the page doesn't show is shown when it becomes the current
 * one: a slider shows its block, a composition its tab, its dialog or the
 * other side of its card. The list follows: the row of what came into sight
 * loses its note, and the rows of what went out of it get it.
 *
 * A change that is out of sight until then has no note: only one that the
 * page can't show at all is listed as "Not shown on the page".
 *
 * Page lifecycle: four pages, opened in parallel. The tests of the page
 * "Pager" share it: the one that stores captions comes after the one that
 * cancels, and the one that changes the view last.
 */
describe("DiffApproval: a change that the page doesn't show", async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let pagerPage: Page
  let storyPage: Page
  let flipPage: Page
  let hiddenPage: Page

  function rects(page: Page): Locator {
    return page.locator('[data-test="diff-approval-highlight-item"]')
  }

  /** The row of a block's only change. */
  function rowOf(page: Page, uuid: string): Locator {
    return diffGroup(page, uuid).locator('[data-test="diff-approval-row"]')
  }

  /** The row of a change, by the place of its field in the approval's input. */
  function rowAt(page: Page, index: number): Locator {
    return page.locator(
      `[data-test="diff-approval-row"][data-test-key="${index}"]`,
    )
  }

  function isShown(row: Locator): Promise<string | null> {
    return row.getAttribute('data-test-shown')
  }

  /**
   * Whether the page shows the change, or would once it's the current one.
   * Only a change without it has the note "Not shown on the page".
   */
  function canShow(row: Locator): Promise<string | null> {
    return row.getAttribute('data-test-can-show')
  }

  /** The element in the block that shows a preview. */
  function previewElement(page: Page, uuid: string): Locator {
    return page.locator(`[data-bk-uuid="${uuid}"] [data-bk-diff-active]`)
  }

  /** What the block's preview marks as new. */
  async function inserted(page: Page, uuid: string): Promise<string> {
    const texts = await previewElement(page, uuid)
      .locator('ins')
      .allTextContents()
    return texts.join(' ')
  }

  /** Whether the current change's rectangle lies on the element. */
  async function rectIsOn(page: Page, element: Locator): Promise<boolean> {
    const rect = rects(page).and(page.locator('[data-test-active="true"]'))
    if ((await rect.count()) !== 1 || (await element.count()) !== 1) {
      return false
    }
    const frame = await rect.boundingBox()
    const box = await element.boundingBox()
    if (!frame || !box) return false
    return (
      Math.abs(frame.x + frame.width / 2 - box.x - box.width / 2) < 3 &&
      Math.abs(frame.y + frame.height / 2 - box.y - box.height / 2) < 3
    )
  }

  /** The approval of a caption for each of the slider's three images. */
  function captions(
    page: Page,
    values = ['The first one', 'The second one', 'The third one'],
  ): Promise<{ applied: boolean }> {
    return runFieldsDiffApproval(page, {
      fields: [IMAGE_1, IMAGE_2, IMAGE_3].map((uuid, index) => ({
        uuid,
        fieldName: 'field_caption',
        value: values[index] ?? '',
      })),
    })
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[pagerPage, storyPage, flipPage, hiddenPage] = await Promise.all([
      openEditor(sandbox, 'Anna Keller', editorPath('/en/pager', 'pager')),
      openEditor(sandbox, 'Anna Keller', editorPath('/en/story', 'story')),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/flip-composition', 'flip-composition'),
      ),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/en/hidden-composition', 'hidden-composition'),
      ),
    ])
    await Promise.all(
      [pagerPage, storyPage, flipPage, hiddenPage].map((page) =>
        openSidebar(page, 'test-cases'),
      ),
    )
  })

  afterAll(async () => {
    await Promise.all(
      [pagerPage, storyPage, flipPage, hiddenPage].map((page) => page.close()),
    )
  })

  afterEach(async () => {
    for (const page of [pagerPage, storyPage, flipPage, hiddenPage]) {
      await cancelLeftoverDiff(page)
      await emitEvent(page, 'select:unselect')
    }
  })

  test('a slider shows the image of the current change, with its preview', async () => {
    const page = pagerPage
    const done = captions(page)
    await diffPanel(page).waitFor()
    await expect.poll(() => diffRows(page).count()).toBe(3)

    // The first image is the shown one, and its caption the first change. The
    // other two are out of sight, but not for good: no row has the note.
    await expect.poll(() => isShown(rowOf(page, IMAGE_1))).toBe('true')
    expect(await isShown(rowOf(page, IMAGE_2))).toBe('false')
    expect(await isShown(rowOf(page, IMAGE_3))).toBe('false')
    for (const uuid of [IMAGE_1, IMAGE_2, IMAGE_3]) {
      expect(await canShow(rowOf(page, uuid))).toBe('true')
    }
    await expect.poll(() => inserted(page, IMAGE_1)).toContain('first one')

    // On to the second image's caption: the slider shows the image.
    await page.keyboard.press('Tab')
    await expect.poll(() => registeredAs(page, IMAGE_2)).toBe('block')
    await expect.poll(() => isShown(rowOf(page, IMAGE_2))).toBe('true')
    await expect.poll(() => isShown(rowOf(page, IMAGE_1))).toBe('false')
    expect(await registeredAs(page, IMAGE_1)).toBe('page')
    // The image that went out of sight gets no note either.
    expect(await canShow(rowOf(page, IMAGE_1))).toBe('true')
    expect(await rowOf(page, IMAGE_2).getAttribute('data-test-active')).toBe(
      'true',
    )
    // Its caption has the preview, and the change's rectangle.
    await expect.poll(() => inserted(page, IMAGE_2)).toContain('second one')
    await expect
      .poll(() => rectIsOn(page, previewElement(page, IMAGE_2)))
      .toBe(true)
    await expect.poll(() => rects(page).count()).toBe(1)

    // Back: the first image is there again, with its preview.
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => registeredAs(page, IMAGE_1)).toBe('block')
    await expect.poll(() => isShown(rowOf(page, IMAGE_1))).toBe('true')
    await expect.poll(() => isShown(rowOf(page, IMAGE_2))).toBe('false')
    await expect.poll(() => inserted(page, IMAGE_1)).toContain('first one')
    await expect
      .poll(() => rectIsOn(page, previewElement(page, IMAGE_1)))
      .toBe(true)

    // What is decided about a change shows on the image that came back.
    await page.keyboard.press('Space')
    await expect.poll(() => previewElement(page, IMAGE_1).count()).toBe(0)
    await page.keyboard.press('Space')
    await expect.poll(() => inserted(page, IMAGE_1)).toContain('first one')

    // Cancelled on the second image: its caption is as it was, nothing is
    // stored, and the slider stays.
    await page.keyboard.press('Tab')
    await expect.poll(() => inserted(page, IMAGE_2)).toContain('second one')
    await cancelDiff(page)
    expect((await done).applied).toBe(false)
    expect(await previewElement(page, IMAGE_2).count()).toBe(0)
    expect(await page.locator(`[data-bk-uuid="${IMAGE_2}"] ins`).count()).toBe(
      0,
    )
    expect(await registeredAs(page, IMAGE_2)).toBe('block')
    for (const uuid of [IMAGE_1, IMAGE_2, IMAGE_3]) {
      expect(await storedFieldValue(page, uuid, 'field_caption')).toBeFalsy()
    }
  })

  // The pager follows the selection. A save doesn't select anything: the
  // slider must not go back to the selected image.
  test('after "Apply" the slider stays where the approval left it', async () => {
    const page = pagerPage
    await show(page, IMAGE_1)

    const done = captions(page)
    await diffPanel(page).waitFor()
    await expect.poll(() => diffRows(page).count()).toBe(3)

    // The second caption is rejected, the third the current one.
    await page.keyboard.press('Tab')
    await expect.poll(() => inserted(page, IMAGE_2)).toContain('second one')
    await page.keyboard.press('Space')
    await expect
      .poll(() => rowOf(page, IMAGE_2).getAttribute('data-test-selected'))
      .toBe('false')
    await page.keyboard.press('Tab')
    await expect.poll(() => registeredAs(page, IMAGE_3)).toBe('block')
    await expect.poll(() => inserted(page, IMAGE_3)).toContain('third one')

    await applyDiff(page)
    expect((await done).applied).toBe(true)
    await expect
      .poll(() => storedFieldValue(page, IMAGE_1, 'field_caption'))
      .toBe('The first one')
    await expect
      .poll(() => storedFieldValue(page, IMAGE_3, 'field_caption'))
      .toBe('The third one')
    expect(await storedFieldValue(page, IMAGE_2, 'field_caption')).toBeFalsy()

    // The saves are done and rendered: the third image is still the shown
    // one, with its caption and no preview.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
    expect(await registeredAs(page, IMAGE_3)).toBe('block')
    expect(await registeredAs(page, IMAGE_1)).toBe('page')
    expect(await page.locator(`[data-bk-uuid="${IMAGE_3}"] ins`).count()).toBe(
      0,
    )
  })

  // Nothing tells beforehand that an element without a box stays without one:
  // the page is asked to show it, and the note comes when it didn't.
  test('a change that stays out of sight when it is the current one gets the note, and keeps it', async () => {
    const page = pagerPage
    await show(page, IMAGE_1)

    // The first image's caption is hidden by the page itself, as a paragraph
    // that hides its own content would: nothing can be asked to show it.
    const hideCaption = (hidden: boolean) =>
      page.evaluate(
        ({ uuid, hidden }) => {
          const element =
            window.__BLOKKLI__!.app!.directive.findEditableElement(
              'field_caption',
              { type: 'paragraph', bundle: 'image', uuid },
            )
          if (element) {
            element.style.display = hidden ? 'none' : ''
          }
        },
        { uuid: IMAGE_1, hidden },
      )
    await hideCaption(true)
    try {
      const done = captions(page, ['First hidden', 'Second', 'Third'])
      await diffPanel(page).waitFor()
      await expect.poll(() => diffRows(page).count()).toBe(3)

      // It is the current change: asked to be shown, and still out of sight.
      expect(await rowOf(page, IMAGE_1).getAttribute('data-test-active')).toBe(
        'true',
      )
      await expect.poll(() => canShow(rowOf(page, IMAGE_1))).toBe('false')
      expect(await isShown(rowOf(page, IMAGE_1))).toBe('false')
      // The other two haven't been asked for: no note.
      expect(await canShow(rowOf(page, IMAGE_2))).toBe('true')
      expect(await canShow(rowOf(page, IMAGE_3))).toBe('true')

      // On to the next: the first one keeps its note.
      await page.keyboard.press('Tab')
      await expect.poll(() => isShown(rowOf(page, IMAGE_2))).toBe('true')
      expect(await canShow(rowOf(page, IMAGE_1))).toBe('false')

      await cancelDiff(page)
      expect((await done).applied).toBe(false)
    } finally {
      await hideCaption(false)
    }
  })

  // Last on its page: it changes the view.
  test('in the Structure view, where nothing can be shown, every change has the note', async () => {
    const page = pagerPage
    await withApp(page, (app) => {
      app.ui.isProxyMode.value = true
    })
    try {
      const done = captions(page, [
        'First again',
        'Second again',
        'Third again',
      ])
      await diffPanel(page).waitFor()
      await expect.poll(() => diffRows(page).count()).toBe(3)

      for (const uuid of [IMAGE_1, IMAGE_2, IMAGE_3]) {
        expect(await isShown(rowOf(page, uuid))).toBe('false')
        expect(await canShow(rowOf(page, uuid))).toBe('false')
      }
      // Going to a change shows nothing there, and changes no note.
      await page.keyboard.press('Tab')
      await expect
        .poll(() => rowOf(page, IMAGE_2).getAttribute('data-test-active'))
        .toBe('true')
      expect(await canShow(rowOf(page, IMAGE_2))).toBe('false')
      expect(await canShow(rowOf(page, IMAGE_1))).toBe('false')

      await cancelDiff(page)
      expect((await done).applied).toBe(false)
    } finally {
      await withApp(page, (app) => {
        app.ui.isProxyMode.value = false
      })
    }
  })

  test('a story shows the section of the current change, and the slider in it its image', async () => {
    const page = storyPage
    const done = runFieldsDiffApproval(page, {
      fields: [
        { uuid: STORY_TEASER, fieldName: 'field_title', value: 'A new title' },
        {
          uuid: STORY_IMAGE_2,
          fieldName: 'field_caption',
          value: 'A new caption',
        },
      ],
    })
    await diffPanel(page).waitFor()
    await expect.poll(() => diffRows(page).count()).toBe(2)

    // The story shows its first section, the teaser.
    await expect.poll(() => isShown(rowOf(page, STORY_TEASER))).toBe('true')
    expect(await isShown(rowOf(page, STORY_IMAGE_2))).toBe('false')
    await expect.poll(() => inserted(page, STORY_TEASER)).toContain('new title')

    // The caption is two sliders deep: the story shows the accordion, and the
    // gallery in it its second image.
    await page.keyboard.press('Tab')
    await expect.poll(() => registeredAs(page, STORY_ACCORDION)).toBe('block')
    await expect.poll(() => registeredAs(page, STORY_IMAGE_2)).toBe('block')
    await expect.poll(() => isShown(rowOf(page, STORY_IMAGE_2))).toBe('true')
    await expect.poll(() => isShown(rowOf(page, STORY_TEASER))).toBe('false')
    await expect
      .poll(() => inserted(page, STORY_IMAGE_2))
      .toContain('new caption')
    // The gallery's band is drawn a frame after the gallery: the rectangle is
    // on the caption where it is then.
    await expect
      .poll(() => rectIsOn(page, previewElement(page, STORY_IMAGE_2)))
      .toBe(true)

    // Back: the teaser's section again, with its preview.
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => registeredAs(page, STORY_TEASER)).toBe('block')
    await expect.poll(() => isShown(rowOf(page, STORY_TEASER))).toBe('true')
    await expect.poll(() => isShown(rowOf(page, STORY_IMAGE_2))).toBe('false')
    await expect.poll(() => inserted(page, STORY_TEASER)).toContain('new title')
    await expect
      .poll(() => rectIsOn(page, previewElement(page, STORY_TEASER)))
      .toBe(true)

    await cancelDiff(page)
    expect((await done).applied).toBe(false)
    expect(
      await page.locator(`[data-bk-uuid="${STORY_TEASER}"] ins`).count(),
    ).toBe(0)
  })

  test("a component of the site shows the part that holds the change's block", async () => {
    const page = flipPage
    const back = page.locator('[data-bkc] [data-side="back"]')
    expect(await back.getAttribute('data-state')).toBe('inactive')

    const done = runFieldsDiffApproval(page, {
      uuid: FLIP_LINK,
      fields: [{ fieldName: 'field_title', value: 'Behind it' }],
    })
    await diffPanel(page).waitFor()

    // The card turns to its back, where the link is.
    await expect.poll(() => back.getAttribute('data-state')).toBe('active')
    await expect.poll(() => isShown(currentDiffRow(page))).toBe('true')
    await expect.poll(() => inserted(page, FLIP_LINK)).toContain('it')
    await expect
      .poll(() => rectIsOn(page, previewElement(page, FLIP_LINK)))
      .toBe(true)

    await cancelDiff(page)
    expect((await done).applied).toBe(false)
  })

  test('a composition shows the tab of the current change, and opens its dialog for it', async () => {
    const page = hiddenPage
    const panels = page.locator('[data-bkc] [data-part="panel"]')
    const dialog = page.locator('[data-bkc] [data-part="dialog"]')
    expect(await panels.nth(1).getAttribute('data-state')).toBe('inactive')
    expect(await dialog.getAttribute('data-state')).toBe('closed')

    // In the list's order: texts out of sight keep their place in the input.
    const done = runFieldsDiffApproval(page, {
      uuid: HIDDEN,
      fields: [
        { fieldName: compositionText('second'), value: 'In the other tab.' },
        { fieldName: compositionText('inside'), value: 'In the open dialog.' },
        { fieldName: compositionText('title'), value: 'Texts in sight' },
      ],
    })
    await diffPanel(page).waitFor()
    await expect.poll(() => diffRows(page).count()).toBe(3)

    // The first change is in the second tab: it becomes the active one.
    expect(await rowAt(page, 0).getAttribute('data-test-active')).toBe('true')
    await expect
      .poll(() => panels.nth(1).getAttribute('data-state'))
      .toBe('active')
    await expect.poll(() => isShown(rowAt(page, 0))).toBe('true')
    expect(await isShown(rowAt(page, 1))).toBe('false')
    // The text in the closed dialog can be shown: its row has no note.
    expect(await canShow(rowAt(page, 1))).toBe('true')
    await expect.poll(() => rects(page).count()).toBe(2)

    // The next one is in the dialog: it opens.
    await page.keyboard.press('Tab')
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('open')
    await expect.poll(() => isShown(rowAt(page, 1))).toBe('true')
    await expect.poll(() => rects(page).count()).toBe(3)

    // On to the title: the dialog closes, and its change isn't shown any more.
    await page.keyboard.press('Tab')
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('closed')
    expect(await rowAt(page, 2).getAttribute('data-test-active')).toBe('true')
    await expect.poll(() => isShown(rowAt(page, 1))).toBe('false')
    await expect.poll(() => rects(page).count()).toBe(2)
    expect(await canShow(rowAt(page, 1))).toBe('true')

    // A click on a change's rectangle on the page closes it too. Dispatched:
    // the page was scrolled to the dialog, and the title may be out of view.
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('open')
    await rects(page)
      .and(page.locator('[data-test-key="2"]'))
      .locator('[data-test="diff-approval-highlight-activate"]')
      .dispatchEvent('click')
    await expect
      .poll(() => rowAt(page, 2).getAttribute('data-test-active'))
      .toBe('true')
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('closed')

    // Cancelled with the dialog's change the current one: the dialog closes.
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('open')
    await cancelDiff(page)
    expect((await done).applied).toBe(false)
    await expect.poll(() => dialog.getAttribute('data-state')).toBe('closed')
    // The tab stays where the approval left it.
    expect(await panels.nth(1).getAttribute('data-state')).toBe('active')
  })
})
