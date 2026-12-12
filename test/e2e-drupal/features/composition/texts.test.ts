import { setup, url } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Locator, Page } from 'playwright-core'
import {
  blockHost,
  editableFrame,
  editableOverlay,
  editableText,
  frameSrc,
  openEditableField,
  plaintextEditor,
  saveByClickAway,
  setFrameValue,
  storedFieldValue,
  waitForEditableText,
} from '../../support/editable'
import { pointAt, selectBlock } from '../../support/blocks'
import {
  closeComplexOption,
  complexOptionOverlay,
} from '../../support/complexOptions'
import { clickItemAction } from '../../support/itemActions'
import { compositionText } from '../../support/composition'
import { recordHydrationMessages } from '../../support/hydration'
import { selectedUuids } from '../../support/selection'
import { countMutations, nextMutation } from '../../support/mutations'
import { dialog } from '../../support/overlays'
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
import { openTranslateDialog, switchLanguage } from '../../support/translations'

const COMPOSITION = seedUuid('paragraph', 'texts-composition')

/** The composition's overlay, opened with its Edit action. */
async function openOverlay(page: Page): Promise<Locator> {
  await selectBlock(page, COMPOSITION)
  await clickItemAction(page, 'edit')
  const overlay = complexOptionOverlay(page, 'composition')
  // The editor is loaded when it opens.
  await overlay
    .locator('[data-test="composition-texts"]')
    .waitFor({ state: 'visible' })
  return overlay
}

/** A text of the composition in its overlay. */
function overlayText(overlay: Locator, key: string): Locator {
  return overlay.locator(`[data-test="composition-text-${key}"]`)
}

/** The input of a plain text in the overlay. */
function overlayInput(overlay: Locator, key: string): Locator {
  return overlayText(overlay, key).locator(
    '[data-test="composition-text-input"]',
  )
}

/**
 * A text of the composition as the editor has it: in the current language,
 * or as the adapter loads it in another.
 */
function textRow(
  page: Page,
  key: string,
  langcode?: string,
): Promise<{ value: string; langcode?: string } | null> {
  return page.evaluate(
    async ({ uuid, name, langcode }) => {
      const app = window.__BLOKKLI__!.app!
      const rows = langcode
        ? await app.adapter.loadTextFieldValuesForLanguage!(langcode)
        : app.fieldValue.getTextFieldValues()
      const row = rows.find((v) => v.uuid === uuid && v.fieldName === name)
      return row ? { value: row.value, langcode: row.langcode } : null
    },
    { uuid: COMPOSITION, name: compositionText(key), langcode },
  )
}

/** The translate dialog's row of a text of the composition. */
function batchRow(page: Page, key: string): Locator {
  return page.locator(
    `[data-test="translations-batch-row"][data-test-key="${COMPOSITION}:${compositionText(key)}"]`,
  )
}

/**
 * A composition whose words are texts of the paragraph
 * (content/nodes/texts-composition.yml): its source refers to them by key
 * (compositions/texts.composition), its field of texts holds them per
 * language.
 * The German translation has no text for `note`. `intro` is a markup text
 * (`v-html`), which Drupal filters with the field's format (basic_html).
 *
 * Page lifecycle: an anonymous page for the server's HTML, then one editor
 * page, in English and then in German.
 */
describe('composition: texts', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  test("renders its texts on the server, a translation's missing one from the source", async () => {
    const page = await openAnonymousPage(sandbox, { public: true })
    const messages = recordHydrationMessages(page)
    const pages = [
      ['/en/texts-composition', 'Words by key', 'A hint', 'First'],
      [
        '/de/texte-komposition',
        'Wörter nach Schlüssel',
        'Ein Hinweis',
        'Erste',
      ],
    ]
    for (const [path, title, hint, tab] of pages) {
      const response = await page.goto(url(path!), { waitUntil: 'hydration' })
      expect(response?.status()).toBe(200)
      const html = (await response?.text()) ?? ''
      expect(html).toMatch(new RegExp(`<h2 title="${hint}"[^>]*>${title}</h2>`))
      expect(html).toMatch(/<p[^>]*>Only in English<\/p>/)
      expect(html).toMatch(new RegExp(`<span>${tab}</span>`))
      expect(html).toContain('<span>Second</span>')
    }
    expect(messages).toEqual([])
    await page.close()
  })

  test('renders a markup text as Drupal filtered it, in each language', async () => {
    const page = await openAnonymousPage(sandbox, { public: true })
    const messages = recordHydrationMessages(page)
    const pages = [
      ['/en/texts-composition', 'An <strong>intro</strong>', 'Its second'],
      [
        '/de/texte-komposition',
        'Eine <strong>Einleitung</strong>',
        'Ihr zweiter',
      ],
    ]
    for (const [path, first, second] of pages) {
      const response = await page.goto(url(path!), { waitUntil: 'hydration' })
      const html = (await response?.text()) ?? ''
      // The container's content, as the server rendered it: the format's
      // paragraphs, without what it removes.
      const intro = /<div class="intro[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(
        html,
      )?.[1]
      expect(intro).toContain(`<p>${first}`)
      expect(intro).toContain(`<p>${second}`)
      expect(intro).not.toMatch(/<script|\son\w+=|javascript:|<\/section>/i)
      expect(await page.evaluate(() => 'bkIntroRan' in window)).toBe(false)
    }
    expect(messages).toEqual([])
    await page.close()
  })

  let page: Page

  afterAll(async () => {
    await page?.close()
  })

  test('editors edit a text where it is, and Drupal stores it', async () => {
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/texts-composition', 'texts-composition'),
    )
    const host = await blockHost(page, COMPOSITION)
    // Each element that shows a text is marked with its field name; a literal
    // label isn't.
    expect(await editableText(page, compositionText('title'), host)).toBe(
      'Words by key',
    )
    expect(await editableText(page, compositionText('firstTab'), host)).toBe(
      'First',
    )

    await openEditableField(page, compositionText('title'), COMPOSITION)
    await plaintextEditor(page).fill('Edited words')
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.keyboard.press('Enter')
    expect(await stored).toMatchObject({
      uuid: COMPOSITION,
      fieldName: compositionText('title'),
      value: 'Edited words',
      langcode: 'en',
    })
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect
      .poll(() => storedFieldValue(page, COMPOSITION, compositionText('title')))
      .toBe('Edited words')
    // Rendered by Vue again, from the stored texts.
    await waitForEditableText(
      page,
      compositionText('title'),
      host,
      'Edited words',
    )
  })

  test('a double click on a label in a button edits the label', async () => {
    const label = page.locator(
      `[data-bk-uuid="${COMPOSITION}"] [data-blokkli-editable-field="${compositionText('firstTab')}"]`,
    )
    const { x, y } = await pointAt(page, label)
    const isSelected = async () =>
      (await selectedUuids(page)).includes(COMPOSITION)
    const editsTheLabel = async () => {
      await page.mouse.dblclick(x, y)
      await plaintextEditor(page).waitFor({ state: 'visible', timeout: 3000 })
      expect(await plaintextEditor(page).inputValue()).toBe('First')
      await page.keyboard.press('Escape')
      await editableOverlay(page).waitFor({ state: 'detached' })
    }

    // Not selected: the first click selects the composition, the second opens
    // the label, as for any text.
    await page.evaluate(() => {
      window.__BLOKKLI__!.app!.eventBus.emit('select:unselect')
    })
    await expect.poll(isSelected).toBe(false)
    await editsTheLabel()

    // Selected: the first click is the button's, the second opens the label.
    expect(await isSelected()).toBe(true)
    await editsTheLabel()
  })

  test("a markup text's frame in the overlay, left as it is, changes nothing", async () => {
    // The stored text isn't what CKEditor makes of it (the fixture has what
    // the format removes): only an edit may store CKEditor's.
    const saves = countMutations(page, 'pbBulkUpdateFieldValues')
    const overlay = await openOverlay(page)
    await overlay.locator('[data-test="composition-text-edit-intro"]').click()
    await editableFrame(page)
    await overlay.locator('[data-test="composition-text-done"]').click()
    await closeComplexOption(page, 'composition')
    expect(saves()).toBe(0)
  })

  test('a markup text is edited in a frame, and Drupal stores it', async () => {
    const intro = page.locator(
      `[data-bk-uuid="${COMPOSITION}"] [data-blokkli-editable-field="${compositionText('intro')}"]`,
    )
    const { x, y } = await pointAt(page, intro)
    await page.mouse.dblclick(x, y)
    // Drupal's form for the text, by its address `<field>:<key>`.
    await editableFrame(page)
    expect(await frameSrc(page)).toContain(
      `/edit/rich_text/${compositionText('intro')}/${COMPOSITION}?`,
    )

    const host = await blockHost(page, COMPOSITION)
    await setFrameValue(page, '<p>Edited <strong>markup</strong></p>')
    await waitForEditableText(
      page,
      compositionText('intro'),
      host,
      'Edited markup',
    )
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await saveByClickAway(page)
    const variables = await stored
    expect(variables).toMatchObject({
      uuid: COMPOSITION,
      fieldName: compositionText('intro'),
      langcode: 'en',
    })
    expect(variables.value).toContain('Edited <strong>markup</strong>')
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect
      .poll(() => storedFieldValue(page, COMPOSITION, compositionText('intro')))
      .toContain('Edited <strong>markup</strong>')
    // Rendered again from what Drupal filtered.
    await waitForEditableText(
      page,
      compositionText('intro'),
      host,
      'Edited markup',
    )
  })

  test('the overlay edits every text, those without an element too, in one batch', async () => {
    const overlay = await openOverlay(page)
    // In the order of the composition: the heading's attribute first.
    const texts = await overlay
      .locator(
        '[data-test="composition-texts"] > [data-test^="composition-text-"]',
      )
      .evaluateAll((elements) =>
        elements.map((element) => element.getAttribute('data-test')),
      )
    expect(texts).toEqual(
      ['hint', 'title', 'note', 'intro', 'firstTab'].map(
        (key) => `composition-text-${key}`,
      ),
    )
    // The source follows, collapsed.
    const source = overlay.locator('[data-test="composition-source"]')
    expect(await source.isVisible()).toBe(true)
    expect(await source.getAttribute('open')).toBeNull()

    expect(await overlayInput(overlay, 'title').inputValue()).toBe(
      'Edited words',
    )
    await overlayInput(overlay, 'hint').fill('A new hint')
    await overlayInput(overlay, 'note').fill('A new note')

    const optionSaves = countMutations(page, 'pbUpdateParagraphOption')
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await closeComplexOption(page, 'composition')
    const variables = await stored
    expect(variables.langcode).toBe('en')
    expect(variables.items).toEqual([
      { uuid: COMPOSITION, name: compositionText('hint'), value: 'A new hint' },
      { uuid: COMPOSITION, name: compositionText('note'), value: 'A new note' },
    ])
    expect(optionSaves()).toBe(0)
    await expect
      .poll(() => storedFieldValue(page, COMPOSITION, compositionText('hint')))
      .toBe('A new hint')
    // The heading's attribute, rendered again from the stored texts.
    const heading = page.locator(
      `[data-bk-uuid="${COMPOSITION}"] [data-blokkli-editable-field="${compositionText('title')}"]`,
    )
    await expect.poll(() => heading.getAttribute('title')).toBe('A new hint')
  })

  test("the overlay edits a markup text in Drupal's frame", async () => {
    // An edit is saved on close, the frame still open.
    const overlay = await openOverlay(page)
    await overlay.locator('[data-test="composition-text-edit-intro"]').click()
    await editableFrame(page)
    expect(await frameSrc(page)).toContain(
      `/edit/rich_text/${compositionText('intro')}/${COMPOSITION}?`,
    )
    await setFrameValue(page, '<p>Overlay <em>markup</em></p>')
    await expect
      .poll(() =>
        overlayText(overlay, 'intro').getAttribute('data-test-changed'),
      )
      .toBe('true')
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await closeComplexOption(page, 'composition')
    const { items } = await stored
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      uuid: COMPOSITION,
      name: compositionText('intro'),
    })
    expect(items[0]?.value).toContain('Overlay <em>markup</em>')
    await expect
      .poll(() => storedFieldValue(page, COMPOSITION, compositionText('intro')))
      .toContain('Overlay <em>markup</em>')
  })

  test('an emptied text keeps the overlay open', async () => {
    const overlay = await openOverlay(page)
    const saves = countMutations(page, 'pbBulkUpdateFieldValues')
    await overlayInput(overlay, 'note').fill('')
    await page
      .locator(
        '[data-test="nested-editor-overlay-close-complex-option-composition"]',
      )
      .click()
    await expect
      .poll(() =>
        overlayText(overlay, 'note').getAttribute('data-test-invalid'),
      )
      .toBe('true')
    expect(await overlay.isVisible()).toBe(true)

    // Its text back, nothing changed: closing stores nothing.
    await overlayInput(overlay, 'note').fill('A new note')
    await closeComplexOption(page, 'composition')
    expect(saves()).toBe(0)
  })

  test('the overlay scrolls with the mouse wheel', async () => {
    // A short window, so that the texts don't fit.
    const viewport = page.viewportSize()!
    await page.setViewportSize({ width: viewport.width, height: 300 })
    const overlay = await openOverlay(page)
    try {
      const editor = overlay.locator('[data-test="composition-editor"]')
      expect(
        await editor.evaluate((el) => el.scrollHeight > el.clientHeight),
      ).toBe(true)
      await overlayText(overlay, 'hint').hover()
      await page.mouse.wheel(0, 200)
      await expect
        .poll(() => editor.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(0)
    } finally {
      await closeComplexOption(page, 'composition')
      await page.setViewportSize(viewport)
    }
  })

  test('translators translate the texts in the workbench', async () => {
    await switchLanguage(page, 'de')
    await openTranslateDialog(page)
    for (const key of ['title', 'hint', 'note', 'firstTab', 'intro']) {
      await batchRow(page, key).waitFor({ state: 'visible' })
    }

    const toggleAll = page.locator('[data-test="selection-table-toggle-all"]')
    if (!(await toggleAll.isChecked())) {
      await toggleAll.click()
    }
    await toggleAll.click()
    await batchRow(page, 'title')
      .locator('[data-test="translations-batch-row-checkbox"]')
      .click()

    const apply = page.locator('[data-test="translations-batch-apply"]')
    await page.locator('[data-test="translations-batch-request"]').click()
    await expect.poll(() => apply.isDisabled()).toBe(false)

    const imported = nextMutation(page, 'pbBulkTranslateFieldValues')
    await apply.click()
    await dialog(page, 'translations-translate').waitFor({ state: 'hidden' })
    const { items } = await imported
    expect(items).toEqual([
      expect.objectContaining({
        uuid: COMPOSITION,
        name: compositionText('title'),
        langcode: 'de',
        value: '[DE] Edited words',
      }),
    ])

    const host = await blockHost(page, COMPOSITION)
    await waitForEditableText(
      page,
      compositionText('title'),
      host,
      '[DE] Edited words',
    )
    // The other texts stay as they are. A text in an attribute is edited in
    // the workbench, not where it is.
    expect(
      await storedFieldValue(page, COMPOSITION, compositionText('hint')),
    ).toBe('Ein Hinweis')
  })

  test('translators translate every text in the overlay', async () => {
    // In German, after the workbench: the translation has no `note`.
    await selectBlock(page, COMPOSITION)
    await clickItemAction(page, 'translate')
    const overlay = complexOptionOverlay(page, 'composition')
    await overlay
      .locator('[data-test="composition-texts"]')
      .waitFor({ state: 'visible' })
    // The texts only: the source is the same in every language.
    expect(
      await overlay.locator('[data-test="composition-source"]').count(),
    ).toBe(0)
    expect(await overlayInput(overlay, 'hint').inputValue()).toBe('Ein Hinweis')
    // A text the translation lacks starts empty, with the English one as
    // placeholder: what the page shows for it.
    const note = overlayInput(overlay, 'note')
    expect(await note.inputValue()).toBe('')
    await expect.poll(() => note.getAttribute('placeholder')).toBe('A new note')

    await note.fill('Eine neue Notiz')
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await closeComplexOption(page, 'composition')
    const variables = await stored
    expect(variables.langcode).toBe('de')
    expect(variables.items).toEqual([
      {
        uuid: COMPOSITION,
        name: compositionText('note'),
        value: 'Eine neue Notiz',
      },
    ])
    // German has a text of its own now; English keeps its.
    await expect
      .poll(() => textRow(page, 'note'))
      .toEqual({ value: 'Eine neue Notiz', langcode: 'de' })
    expect(await textRow(page, 'note', 'en')).toEqual({
      value: 'A new note',
      langcode: 'en',
    })

    // A double-click on the composition opens it too. With Ctrl held, it
    // goes to the block, past the text under the pointer.
    const heading = page.locator(
      `[data-bk-uuid="${COMPOSITION}"] [data-blokkli-editable-field="${compositionText('title')}"]`,
    )
    const { x, y } = await pointAt(page, heading)
    await page.keyboard.down('Control')
    await page.mouse.dblclick(x, y)
    await page.keyboard.up('Control')
    await overlay
      .locator('[data-test="composition-texts"]')
      .waitFor({ state: 'visible' })
    expect(await note.inputValue()).toBe('Eine neue Notiz')
    await closeComplexOption(page, 'composition')
  })
})
