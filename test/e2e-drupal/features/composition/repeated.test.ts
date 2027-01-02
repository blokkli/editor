import { setup, url } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import { doubleClick, selectBlock } from '../../support/blocks'
import { blockTextKeys } from '../../support/blockTexts'
import { commandIds, runCommand } from '../../support/commands'
import {
  closeComplexOption,
  complexOptionOverlay,
} from '../../support/complexOptions'
import { compositionText } from '../../support/composition'
import {
  editableFrame,
  editableOverlay,
  plaintextEditor,
  saveByClickAway,
  setFrameValue,
} from '../../support/editable'
import { emitEvent } from '../../support/events'
import { recordHydrationMessages } from '../../support/hydration'
import { clickItemAction } from '../../support/itemActions'
import { countMutations, nextMutation } from '../../support/mutations'
import { afterDoubleClickTime } from '../../support/pointer'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import {
  editorPath,
  openAnonymousPage,
  openEditor,
} from '../../support/session'

const COMPOSITION = seedUuid('paragraph', 'repeated-composition')
const PLAN = compositionText('plan')
const MON = compositionText('mon')
const NOTICE = compositionText('notice')

/**
 * A composition can refer to a text in several places: an editor changes it in
 * any of them, and all of them show it.
 *
 * content/compositions/repeated.composition, on the page "Repeated texts": tabs
 * whose label is also their panel's heading, once with both displayed ("plan"),
 * once as columns, where the tab list isn't displayed ("mon", "tue"); and a
 * markup text shown twice ("notice").
 *
 * Page lifecycle: an anonymous page for the server's HTML, then one editor page.
 * The tests change different texts.
 */
describe('composition: a text in several places', async () => {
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
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    // What the test left open: unchanged, so nothing is saved.
    if (await editableOverlay(page).isVisible()) {
      await saveByClickAway(page)
      await editableOverlay(page).waitFor({ state: 'detached' })
    }
    await emitEvent(page, 'select:unselect')
  })

  /** The element that shows a text, in a part of the tabs or anywhere. */
  function place(name: string, part?: 'trigger' | 'panel'): Locator {
    return page.locator(
      `[data-bk-uuid="${COMPOSITION}"] ${part ? `[data-part="${part}"] ` : ''}[data-blokkli-editable-field="${name}"]`,
    )
  }

  const shown = (name: string): Promise<string[]> =>
    place(name).evaluateAll((elements) =>
      elements.map((el) => el.textContent?.trim() ?? ''),
    )

  /** The editor is right above the element. */
  async function isAt(target: Locator): Promise<void> {
    await expect
      .poll(async () => {
        const editor = (await editableOverlay(page).boundingBox())!
        const box = (await target.boundingBox())!
        const gap = box.y - editor.y - editor.height
        return gap > 0 && gap < 40
      })
      .toBe(true)
  }

  test('the server renders every place, and the browser takes them as they are', async () => {
    const visitor = await openAnonymousPage(sandbox, { public: true })
    const messages = recordHydrationMessages(visitor)
    const response = await visitor.goto(url('/en/repeated-texts'), {
      waitUntil: 'hydration',
    })
    const html = (await response?.text()) ?? ''
    for (const words of ['Plan your visit', 'Monday', 'Tuesday']) {
      expect(html).toContain(`<span>${words}</span>`)
      expect(html).toMatch(new RegExp(`<h3[^>]*>${words}</h3>`))
    }
    expect(
      html.match(/<p>A <strong>stored<\/strong> notice<\/p>/g),
    ).toHaveLength(2)
    expect(messages).toEqual([])
    await visitor.close()
  })

  test('a text opens at the place that was clicked, and an edit there changes all of them', async () => {
    const label = place(PLAN, 'trigger')
    const heading = place(PLAN, 'panel')
    // Far enough from each other to tell where the editor is.
    const between =
      (await heading.boundingBox())!.y - (await label.boundingBox())!.y
    expect(between).toBeGreaterThan(80)

    const sent = countMutations(page, 'pbUpdateFieldValue')
    let words = 'Plan your visit'
    for (const [target, next] of [
      [label, 'From the label'],
      [heading, 'From the heading'],
    ] as const) {
      await doubleClick(page, target)
      await plaintextEditor(page).waitFor({ state: 'visible' })
      expect(await plaintextEditor(page).inputValue()).toBe(words)
      await isAt(target)

      // Both places show what is typed.
      await plaintextEditor(page).fill(next)
      await expect.poll(() => shown(PLAN)).toEqual([next, next])

      const stored = nextMutation(page, 'pbUpdateFieldValue')
      await saveByClickAway(page)
      expect(await stored).toMatchObject({
        uuid: COMPOSITION,
        fieldName: PLAN,
        value: next,
      })
      await editableOverlay(page).waitFor({ state: 'detached' })
      await expect.poll(() => shown(PLAN)).toEqual([next, next])
      await afterDoubleClickTime(page)
      words = next
    }
    expect(sent()).toBe(2)
  })

  test("a command opens a text at the place that's displayed, and is there once", async () => {
    // The label comes first, but the columns don't display the tab list.
    expect(await place(MON, 'trigger').isVisible()).toBe(false)
    expect(await place(MON, 'panel').isVisible()).toBe(true)

    await selectBlock(page, COMPOSITION)
    const commands = (await commandIds(page)).filter((id) =>
      id.endsWith(`:${MON}`),
    )
    expect(commands).toEqual([`feature:editable:edit:${COMPOSITION}:${MON}`])
    await runCommand(page, commands[0]!)
    await plaintextEditor(page).waitFor({ state: 'visible' })
    expect(await plaintextEditor(page).inputValue()).toBe('Monday')
    await isAt(place(MON, 'panel'))
  })

  test('a markup text changes in both places', async () => {
    const places = place(NOTICE)
    expect(await places.count()).toBe(2)
    await doubleClick(page, places.nth(1))
    await editableFrame(page)
    await setFrameValue(page, '<p>An <em>edited</em> notice</p>')
    const both = ['An edited notice', 'An edited notice']
    await expect.poll(() => shown(NOTICE)).toEqual(both)

    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await saveByClickAway(page)
    expect((await stored).value).toContain('An <em>edited</em> notice')
    await editableOverlay(page).waitFor({ state: 'detached' })
    // Rendered again, from what Drupal filtered.
    await expect
      .poll(() => places.evaluateAll((all) => all.map((el) => el.innerHTML)))
      .toEqual([
        expect.stringContaining('An <em>edited</em> notice'),
        expect.stringContaining('An <em>edited</em> notice'),
      ])
  })

  test('the overlay has one row for each text', async () => {
    await selectBlock(page, COMPOSITION)
    await clickItemAction(page, 'edit')
    const overlay = complexOptionOverlay(page, 'composition')
    await overlay
      .locator('[data-test="block-texts"]')
      .waitFor({ state: 'visible' })
    expect(await blockTextKeys(overlay)).toEqual([
      'plan',
      'notice',
      'mon',
      'hours',
      'tue',
    ])
    await closeComplexOption(page, 'composition')
  })
})
