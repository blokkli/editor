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
import { recordHydrationMessages } from '../../support/hydration'
import { selectBlock } from '../../support/blocks'
import {
  blockText,
  blockTextInput,
  blockTextKeys,
} from '../../support/blockTexts'
import { clickItemAction, itemActionDisabled } from '../../support/itemActions'
import { countMutations, nextMutation } from '../../support/mutations'
import { closeNestedEditor, nestedEditorOverlay } from '../../support/overlays'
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
import { switchLanguage } from '../../support/translations'

const FRAGMENT = seedUuid('paragraph', 'fragment-texts')
const WITHOUT_TEXTS = seedUuid('paragraph', 'fragment-without-texts')

/** The name a text of a fragment is edited as: `<field>:<key>`. */
function fragmentText(key: string): string {
  return `field_blokkli_fragment_texts:${key}`
}

/** The fragment's texts, opened with its Edit action. */
async function openTexts(page: Page): Promise<Locator> {
  await selectBlock(page, FRAGMENT)
  await clickItemAction(page, 'edit')
  const overlay = nestedEditorOverlay(page, 'fragment-texts')
  await overlay
    .locator('[data-test="block-texts"]')
    .waitFor({ state: 'visible' })
  return overlay
}

/** The fragment section's name for screen readers: its text `label`. */
function sectionLabel(page: Page): Promise<string | null> {
  return page.locator('[data-test="fragment-texts"]').getAttribute('aria-label')
}

/**
 * The texts of a fragment (content/nodes/fragment-texts.yml): the test
 * fragment `texts_test` declares them with their defaults
 * (sandbox/frontend/app/components/Paragraph/BlokkliFragment/Texts). Its title
 * is stored in English only, its subtitle never, and its note is empty by
 * default. Its intro is markup, stored in English with a link: the site's
 * filter gives the link a target. A text of "removed", which the fragment no
 * longer has, is stored too.
 *
 * Page lifecycle: an anonymous page for the server's HTML, then one editor
 * page.
 */
describe('fragments: texts', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  test('renders the stored text, else the default in the language, on the server', async () => {
    const page = await openAnonymousPage(sandbox, { public: true })
    const messages = recordHydrationMessages(page)
    const pages = [
      [
        '/en/fragment-texts',
        'A stored title',
        'The default subtitle',
        // What Drupal filtered: the site's filter gives a link its target.
        /data-test="fragment-texts-intro"[^>]*>\s*<p>A <a href="https:\/\/example\.com" target="_blank"[^>]*>stored/,
      ],
      [
        '/de/fragment-texte',
        'Der vorgegebene Titel',
        'Der vorgegebene Untertitel',
        // The default, as its code has it.
        /data-test="fragment-texts-intro"[^>]*>\s*<p>Die vorgegebene <strong>Einleitung<\/strong><\/p>/,
      ],
    ] as const
    for (const [path, title, subtitle, intro] of pages) {
      const response = await page.goto(url(path), { waitUntil: 'hydration' })
      expect(response?.status()).toBe(200)
      const html = (await response?.text()) ?? ''
      expect(html).toMatch(
        new RegExp(`data-test="fragment-texts-title"[^>]*>\\s*${title}\\s*<`),
      )
      expect(html).toMatch(
        new RegExp(
          `data-test="fragment-texts-subtitle"[^>]*>\\s*${subtitle}\\s*<`,
        ),
      )
      // The note is empty by default: the fragment leaves it out.
      expect(html).not.toContain('data-test="fragment-texts-note"')
      expect(html).toMatch(intro)
      // A text that the fragment no longer has isn't shown.
      expect(
        await page.locator('[data-test="fragment-texts"]').innerText(),
      ).not.toContain('An old text')
    }
    expect(messages).toEqual([])
    await page.close()
  })

  let page: Page

  afterAll(async () => {
    await page?.close()
  })

  test("a text that isn't stored has its default as its value", async () => {
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/fragment-texts', 'fragment-texts'),
    )
    const host = await blockHost(page, FRAGMENT)
    expect(await editableText(page, fragmentText('subtitle'), host)).toBe(
      'The default subtitle',
    )
    // What the agent and the translations read: not an empty text.
    expect(
      await page.evaluate(
        ({ uuid, name }) =>
          window.__BLOKKLI__!.app!.fieldValue.readRawValue(
            'paragraph',
            uuid,
            'blokkli_fragment',
            name,
            'plain',
          ),
        { uuid: FRAGMENT, name: fragmentText('subtitle') },
      ),
    ).toBe('The default subtitle')
  })

  test('editors edit a text where it is, and Drupal stores it', async () => {
    const host = await blockHost(page, FRAGMENT)
    await openEditableField(page, fragmentText('title'), FRAGMENT)
    expect(await plaintextEditor(page).inputValue()).toBe('A stored title')
    await plaintextEditor(page).fill('An edited title')
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.keyboard.press('Enter')
    expect(await stored).toMatchObject({
      uuid: FRAGMENT,
      fieldName: fragmentText('title'),
      value: 'An edited title',
      langcode: 'en',
    })
    await editableOverlay(page).waitFor({ state: 'detached' })
    await expect
      .poll(() => storedFieldValue(page, FRAGMENT, fragmentText('title')))
      .toBe('An edited title')
    // Rendered by Vue again, from the stored texts.
    await waitForEditableText(
      page,
      fragmentText('title'),
      host,
      'An edited title',
    )
  })

  test('a cleared text shows its default again', async () => {
    const host = await blockHost(page, FRAGMENT)
    await openEditableField(page, fragmentText('title'), FRAGMENT)
    await plaintextEditor(page).fill('')
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await page.keyboard.press('Enter')
    expect(await stored).toMatchObject({
      uuid: FRAGMENT,
      fieldName: fragmentText('title'),
      value: '',
    })
    await editableOverlay(page).waitFor({ state: 'detached' })
    // Drupal stores no text for the key.
    await expect
      .poll(() => storedFieldValue(page, FRAGMENT, fragmentText('title')))
      .toBeNull()
    await waitForEditableText(
      page,
      fragmentText('title'),
      host,
      'The default title',
    )
  })

  test('the editor reads no text that the fragment no longer has', async () => {
    // The scores and checks read these rows: the page doesn't show "removed".
    const rows = await page.evaluate(
      (uuid) =>
        window
          .__BLOKKLI__!.app!.fieldValue.getTextFieldValues()
          .filter((row) => row.uuid === uuid)
          .map((row) => row.fieldName),
      FRAGMENT,
    )
    expect(rows).toContain(fragmentText('intro'))
    expect(rows).not.toContain(fragmentText('removed'))
    // A markup text's raw value is what Drupal stores, not what it filtered.
    expect(
      await page.evaluate(
        ({ uuid, name }) =>
          window.__BLOKKLI__!.app!.fieldValue.readRawValue(
            'paragraph',
            uuid,
            'blokkli_fragment',
            name,
            'markup',
          ),
        { uuid: FRAGMENT, name: fragmentText('intro') },
      ),
    ).toBe('<p>A <a href="https://example.com">stored</a> intro</p>')
  })

  test("a markup text is edited in Drupal's frame, and the page shows what Drupal filtered", async () => {
    await openEditableField(page, fragmentText('intro'), FRAGMENT)
    await editableFrame(page)
    expect(await frameSrc(page)).toContain(
      `/edit/rich_text/${fragmentText('intro')}/${FRAGMENT}?`,
    )
    const host = await blockHost(page, FRAGMENT)
    await setFrameValue(
      page,
      '<p>An <a href="https://example.org">edited</a> intro</p>',
    )
    // The live preview: Drupal formats the text into the block.
    await expect
      .poll(() => editableText(page, fragmentText('intro'), host), {
        timeout: 10_000,
      })
      .toMatch(/^An edited/)
    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await saveByClickAway(page)
    const variables = await stored
    expect(variables).toMatchObject({
      uuid: FRAGMENT,
      fieldName: fragmentText('intro'),
      langcode: 'en',
    })
    expect(variables.value).toContain(
      '<a href="https://example.org">edited</a>',
    )
    await editableOverlay(page).waitFor({ state: 'detached' })
    // Rendered by Vue again, from what Drupal filtered.
    const intro = page.locator(
      `[data-bk-uuid="${FRAGMENT}"] [data-test="fragment-texts-intro"]`,
    )
    await expect
      .poll(() => intro.innerHTML())
      .toMatch(/<a href="https:\/\/example\.org" target="_blank"[^>]*>edited/)
  })

  test('Edit opens every text of the fragment, by label, in its order', async () => {
    const overlay = await openTexts(page)
    expect(await blockTextKeys(overlay)).toEqual([
      'title',
      'subtitle',
      'note',
      'label',
      'intro',
      'heading',
    ])
    expect(
      await blockText(overlay, 'label')
        .locator('[data-test="block-text-label"]')
        .innerText(),
    ).toBe('Name for screen readers')
    // A text that isn't stored is empty, and shows its default.
    const subtitle = blockTextInput(overlay, 'subtitle')
    expect(await subtitle.inputValue()).toBe('')
    expect(await subtitle.getAttribute('placeholder')).toBe(
      'The default subtitle',
    )
    expect(await blockTextInput(overlay, 'heading').inputValue()).toBe(
      'A stored heading',
    )
    // The markup intro shows its text, which opens Drupal's frame.
    const intro = blockText(overlay, 'intro')
    const preview = intro.locator('[data-test="block-text-edit-intro"]')
    expect(await preview.innerText()).toContain('An edited intro')
    await preview.click()
    await editableFrame(page)
    expect(await frameSrc(page)).toContain(
      `/edit/rich_text/${fragmentText('intro')}/`,
    )
    await intro.locator('[data-test="block-text-cancel"]').click()

    // Nothing changed: closing stores nothing.
    const saves = countMutations(page, 'pbBulkUpdateFieldValues')
    await closeNestedEditor(page, 'fragment-texts')
    expect(saves()).toBe(0)
  })

  test('a text without an element is saved, and cleared shows its default', async () => {
    let overlay = await openTexts(page)
    await blockTextInput(overlay, 'label').fill('Some texts')
    let stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await closeNestedEditor(page, 'fragment-texts')
    expect((await stored).items).toEqual([
      { uuid: FRAGMENT, name: fragmentText('label'), value: 'Some texts' },
    ])
    await expect.poll(() => sectionLabel(page)).toBe('Some texts')

    overlay = await openTexts(page)
    expect(await blockTextInput(overlay, 'label').inputValue()).toBe(
      'Some texts',
    )
    await blockTextInput(overlay, 'label').fill('')
    stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await closeNestedEditor(page, 'fragment-texts')
    expect((await stored).items).toEqual([
      { uuid: FRAGMENT, name: fragmentText('label'), value: '' },
    ])
    await expect
      .poll(() => storedFieldValue(page, FRAGMENT, fragmentText('label')))
      .toBeNull()
    await expect.poll(() => sectionLabel(page)).toBe('Texts')
  })

  test('a required text keeps the overlay open when emptied', async () => {
    const overlay = await openTexts(page)
    const saves = countMutations(page, 'pbBulkUpdateFieldValues')
    await blockTextInput(overlay, 'heading').fill('')
    await page
      .locator('[data-test="nested-editor-overlay-close-fragment-texts"]')
      .click()
    await expect
      .poll(() =>
        blockText(overlay, 'heading').getAttribute('data-test-invalid'),
      )
      .toBe('true')
    expect(await overlay.isVisible()).toBe(true)

    // Its text back, nothing changed: closing stores nothing.
    await blockTextInput(overlay, 'heading').fill('A stored heading')
    await closeNestedEditor(page, 'fragment-texts')
    expect(saves()).toBe(0)
  })

  test("a fragment without texts can't be edited", async () => {
    await selectBlock(page, WITHOUT_TEXTS)
    expect(await itemActionDisabled(page, 'edit')).toBe(true)
    await selectBlock(page, FRAGMENT)
    expect(await itemActionDisabled(page, 'edit')).toBe(false)
  })

  // Last: it switches the page to German.
  test("a translation's frame starts from the default in its language", async () => {
    // The fragment has no German translation: the page shows the German
    // defaults, not the English texts.
    await switchLanguage(page, 'de')
    await openEditableField(page, fragmentText('intro'), FRAGMENT)
    const frame = await editableFrame(page)
    await expect
      .poll(() => frame.locator('.ck-editor__editable').innerText())
      .toBe('Die vorgegebene Einleitung')
  })
})
