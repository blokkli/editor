import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { selectBlock } from '../../support/blocks'
import {
  blockText,
  blockTextInput,
  blockTextKeys,
} from '../../support/blockTexts'
import { emitEvent } from '../../support/events'
import { FRAGMENT_TEXTS_FIELD, fragmentText } from '../../support/fragments'
import { clickItemAction } from '../../support/itemActions'
import { nextMutation } from '../../support/mutations'
import {
  closeNestedEditor,
  dismissMessages,
  nestedEditorOverlay,
} from '../../support/overlays'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import {
  batchTextKeys,
  batchTextRow,
  closeTranslateDialog,
  openTranslateDialogFor,
  switchLanguage,
  type BlockTexts,
} from '../../support/translations'

const FRAGMENT = seedUuid('paragraph', 'fragment-translations')
const TEXTS: BlockTexts = {
  uuid: FRAGMENT,
  field: FRAGMENT_TEXTS_FIELD,
  keys: ['title', 'subtitle', 'note', 'label', 'intro', 'heading', 'closing'],
}
// The note's default is empty: there is nothing to translate.
const LISTED: BlockTexts = {
  ...TEXTS,
  keys: TEXTS.keys.filter((key) => key !== 'note'),
}

/** Writes a text of the fragment in the current language. */
async function writeText(page: Page, key: string, value: string) {
  const stored = nextMutation(page, 'pbUpdateFieldValue')
  await page.evaluate(
    ({ uuid, fieldName, value }) => {
      const app = window.__BLOKKLI__!.app!
      void app.state.mutateWithLoadingState(() =>
        app.adapter.updateFieldValue!({ uuid, fieldName, fieldValue: value }),
      )
    },
    { uuid: FRAGMENT, fieldName: fragmentText(key), value },
  )
  await stored
}

/** The keys of the fragment's outdated German texts, as Drupal has them. */
function outdatedTexts(page: Page): Promise<string[]> {
  return page.evaluate(
    async ({ uuid, prefix }) => {
      const app = window.__BLOKKLI__!.app!
      const rows = await app.adapter.loadTextFieldValuesForLanguage!('de')
      return rows
        .filter((v) => v.uuid === uuid && v.isOutdated)
        .map((v) => v.fieldName.slice(prefix.length))
    },
    { uuid: FRAGMENT, prefix: fragmentText('') },
  )
}

/**
 * The German translation of a fragment's texts
 * (content/nodes/fragment-translations.yml): every text of the fragment takes
 * part, also one that shows its default. A default translates a default, one
 * that German lacks translates nothing. Its title is translated, its heading
 * stored in English only, its intro in German only (it translates the English
 * default). Its subtitle and label show their defaults, its closing the
 * English default: the fragment has no German one.
 *
 * Page lifecycle: one editor page, switched between English (to change a
 * source text) and German. The tests build on each other.
 */
describe('fragments: translations of texts', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/fragment-translations', 'fragment-translations'),
    )
    await switchLanguage(page, 'de')
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    await emitEvent(page, 'select:unselect')
    await dismissMessages(page)
  })

  test('the workbench lists every text, and selects those that German lacks', async () => {
    await openTranslateDialogFor(page, LISTED)
    expect(await batchTextKeys(page, TEXTS, 'shown')).toEqual(LISTED.keys)
    expect(await batchTextKeys(page, TEXTS, 'selected')).toEqual([
      'heading',
      'closing',
    ])
    expect(await batchTextKeys(page, TEXTS, 'outdated')).toEqual([])

    // German's defaults are its translations; one it lacks is none.
    const current = (key: string) =>
      batchTextRow(page, TEXTS, key).locator(
        '[data-test="translations-batch-row-current"]',
      )
    expect(await current('subtitle').innerText()).toBe(
      'Der vorgegebene Untertitel',
    )
    expect(await current('label').innerText()).toBe('Texts')
    expect(await current('closing').count()).toBe(0)
    await closeTranslateDialog(page)
  })

  test('an English text changed makes its German text outdated', async () => {
    await switchLanguage(page, 'en')
    await writeText(page, 'title', 'A changed title')
    await switchLanguage(page, 'de')
    expect(await outdatedTexts(page)).toEqual(['title'])

    await openTranslateDialogFor(page, LISTED)
    expect(await batchTextKeys(page, TEXTS, 'selected')).toEqual([
      'title',
      'heading',
      'closing',
    ])
    expect(await batchTextKeys(page, TEXTS, 'outdated')).toEqual(['title'])
    await closeTranslateDialog(page)
  })

  test('auto-translation translates only what German lacks or is outdated', async () => {
    await selectBlock(page, FRAGMENT)
    const requested = nextMutation(page, 'pbRequestTranslation')
    await clickItemAction(page, 'auto-translate')
    const { items } = await requested
    expect(
      items
        .map((item) => ({ key: item.key, text: item.text }))
        .sort((a, b) => a.key.localeCompare(b.key)),
    ).toEqual(
      [
        { key: 'closing', text: 'Only in English' },
        { key: 'heading', text: 'A stored heading' },
        { key: 'title', text: 'A changed title' },
      ].map(({ key, text }) => ({
        key: `${FRAGMENT}:${fragmentText(key)}`,
        text,
      })),
    )

    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    await page.locator('[data-test="diff-approval-cancel"]').click()
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'detached' })
  })

  test('"Edit translation…" opens the texts beside the English ones', async () => {
    await selectBlock(page, FRAGMENT)
    await clickItemAction(page, 'translate')
    const overlay = nestedEditorOverlay(page, 'fragment-texts')
    await overlay
      .locator('[data-test="block-texts"]')
      .waitFor({ state: 'visible' })

    const source = (key: string) =>
      blockText(overlay, key).locator('[data-test="block-text-source"]')
    // The English text, stored or the default.
    await expect.poll(() => source('title').innerText()).toBe('A changed title')
    expect(await source('subtitle').innerText()).toBe('The default subtitle')
    expect(await source('intro').innerText()).toBe('The default intro')

    // A German text that isn't stored shows the German default.
    const subtitle = blockTextInput(overlay, 'subtitle')
    expect(await subtitle.inputValue()).toBe('')
    expect(await subtitle.getAttribute('placeholder')).toBe(
      'Der vorgegebene Untertitel',
    )
    // The English one where German has none.
    expect(
      await blockTextInput(overlay, 'closing').getAttribute('placeholder'),
    ).toBe('Only in English')
    expect(await blockTextInput(overlay, 'title').inputValue()).toBe(
      'Ein gespeicherter Titel',
    )

    // The title translates an earlier English text: confirmed, it is saved
    // as it is, up to date.
    await expect
      .poll(() => blockTextKeys(overlay, 'data-test-outdated'))
      .toEqual(['title'])
    await blockText(overlay, 'title')
      .locator('[data-test="block-text-confirm"]')
      .click()
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await closeNestedEditor(page, 'fragment-texts')
    expect((await stored).items).toEqual([
      {
        uuid: FRAGMENT,
        name: fragmentText('title'),
        value: 'Ein gespeicherter Titel',
      },
    ])
    await expect.poll(() => outdatedTexts(page)).toEqual([])
  })
})
