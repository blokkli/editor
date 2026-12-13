import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { selectBlock } from '../../support/blocks'
import {
  closeComplexOption,
  complexOptionOverlay,
} from '../../support/complexOptions'
import { blockText, blockTextKeys } from '../../support/blockTexts'
import {
  COMPOSITION_TEXTS_FIELD,
  compositionText,
} from '../../support/composition'
import { storedFieldValue } from '../../support/editable'
import { emitEvent } from '../../support/events'
import { clickItemAction } from '../../support/itemActions'
import { nextMutation } from '../../support/mutations'
import { dialog, dismissMessages } from '../../support/overlays'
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

const COMPOSITION = seedUuid('paragraph', 'texts-composition')
const KEYS = ['title', 'hint', 'note', 'firstTab', 'intro']
const TEXTS: BlockTexts = {
  uuid: COMPOSITION,
  field: COMPOSITION_TEXTS_FIELD,
  keys: KEYS,
}

/** Writes a text of the composition in the current language. */
async function writeText(page: Page, key: string, value: string) {
  const stored = nextMutation(page, 'pbUpdateFieldValue')
  await page.evaluate(
    ({ uuid, fieldName, value }) => {
      const app = window.__BLOKKLI__!.app!
      void app.state.mutateWithLoadingState(() =>
        app.adapter.updateFieldValue!({ uuid, fieldName, fieldValue: value }),
      )
    },
    { uuid: COMPOSITION, fieldName: compositionText(key), value },
  )
  await stored
}

/** The keys of the composition's outdated German texts, as Drupal has them. */
function outdatedTexts(page: Page): Promise<string[]> {
  return page.evaluate(
    async ({ uuid, prefix }) => {
      const app = window.__BLOKKLI__!.app!
      const rows = await app.adapter.loadTextFieldValuesForLanguage!('de')
      return rows
        .filter((v) => v.uuid === uuid && v.isOutdated)
        .map((v) => v.fieldName.slice(prefix.length))
    },
    { uuid: COMPOSITION, prefix: compositionText('') },
  )
}

/** The languages in which the editor shows the composition outdated. */
function blockOutdated(page: Page): Promise<string[]> {
  return page.evaluate(
    (uuid) =>
      window.__BLOKKLI__!.app!.blocks.getBlock(uuid)?.outdatedTranslations ??
      [],
    COMPOSITION,
  )
}

/**
 * A composition's texts are outdated each on its own: a German text is
 * outdated once its English text changed (content/nodes/texts-composition.yml,
 * whose German translation has no `note`).
 *
 * Page lifecycle: one editor page, switched between English (to change a
 * source text) and German. The tests build on each other.
 */
describe('composition: outdated texts', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/texts-composition', 'texts-composition'),
    )
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    await emitEvent(page, 'select:unselect')
    await dismissMessages(page)
  })

  test('the workbench selects and marks only the text whose source changed', async () => {
    await writeText(page, 'hint', 'A changed hint')
    await switchLanguage(page, 'de')
    expect(await outdatedTexts(page)).toEqual(['hint'])
    expect(await blockOutdated(page)).toEqual(['de'])

    await openTranslateDialogFor(page, TEXTS)
    // The outdated text and the missing one.
    expect(await batchTextKeys(page, TEXTS, 'selected')).toEqual([
      'hint',
      'note',
    ])
    expect(await batchTextKeys(page, TEXTS, 'outdated')).toEqual(['hint'])

    const onlyOutdated = page.locator(
      '[data-test="translations-batch-only-outdated"]',
    )
    await onlyOutdated.click()
    await expect
      .poll(() => batchTextKeys(page, TEXTS, 'shown'))
      .toEqual(['hint'])
    await onlyOutdated.click()
    await expect.poll(() => batchTextKeys(page, TEXTS, 'shown')).toEqual(KEYS)
    await closeTranslateDialog(page)
  })

  test('a translated text is up to date, and so is the composition', async () => {
    await openTranslateDialogFor(page, TEXTS)
    const toggleAll = page.locator('[data-test="selection-table-toggle-all"]')
    if (!(await toggleAll.isChecked())) {
      await toggleAll.click()
    }
    await toggleAll.click()
    await batchTextRow(page, TEXTS, 'hint')
      .locator('[data-test="translations-batch-row-checkbox"]')
      .click()

    const apply = page.locator('[data-test="translations-batch-apply"]')
    await page.locator('[data-test="translations-batch-request"]').click()
    await expect.poll(() => apply.isDisabled()).toBe(false)
    const imported = nextMutation(page, 'pbBulkTranslateFieldValues')
    await apply.click()
    await dialog(page, 'translations-translate').waitFor({ state: 'hidden' })
    expect((await imported).items).toEqual([
      expect.objectContaining({
        name: compositionText('hint'),
        langcode: 'de',
      }),
    ])

    await expect.poll(() => blockOutdated(page)).toEqual([])
    expect(await outdatedTexts(page)).toEqual([])

    await openTranslateDialogFor(page, TEXTS)
    expect(await batchTextKeys(page, TEXTS, 'outdated')).toEqual([])
    expect(await batchTextKeys(page, TEXTS, 'selected')).toEqual(['note'])
    await closeTranslateDialog(page)
  })

  test('auto-translation translates only the missing and outdated texts', async () => {
    await switchLanguage(page, 'en')
    await writeText(page, 'title', 'Changed words')
    await switchLanguage(page, 'de')
    expect(await outdatedTexts(page)).toEqual(['title'])

    await selectBlock(page, COMPOSITION)
    const requested = nextMutation(page, 'pbRequestTranslation')
    await clickItemAction(page, 'auto-translate')
    const { items } = await requested
    expect(items.map((item) => item.key).sort()).toEqual(
      [
        `${COMPOSITION}:${compositionText('note')}`,
        `${COMPOSITION}:${compositionText('title')}`,
      ].sort(),
    )

    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    await page.locator('[data-test="diff-approval-cancel"]').click()
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'detached' })
  })

  test('"Mark as up-to-date" makes every text up to date', async () => {
    await switchLanguage(page, 'en')
    await writeText(page, 'firstTab', 'Primary')
    await switchLanguage(page, 'de')
    expect((await outdatedTexts(page)).sort()).toEqual(['firstTab', 'title'])

    await selectBlock(page, COMPOSITION)
    const cleared = nextMutation(page, 'pbClearOutdatedTranslation')
    await clickItemAction(page, 'mark-translation-up-to-date')
    expect((await cleared).uuids).toEqual([COMPOSITION])

    await expect.poll(() => blockOutdated(page)).toEqual([])
    expect(await outdatedTexts(page)).toEqual([])
  })

  test("the overlay marks an outdated text, and one that's still correct is up to date", async () => {
    await switchLanguage(page, 'en')
    await writeText(page, 'hint', 'Another hint')
    await switchLanguage(page, 'de')
    expect(await outdatedTexts(page)).toEqual(['hint'])
    const german = await storedFieldValue(
      page,
      COMPOSITION,
      compositionText('hint'),
    )

    await selectBlock(page, COMPOSITION)
    await clickItemAction(page, 'translate')
    const overlay = complexOptionOverlay(page, 'composition')
    const hint = blockText(overlay, 'hint')
    await hint.waitFor({ state: 'visible' })
    // The English text beside the German one.
    await expect
      .poll(() => hint.locator('[data-test="block-text-source"]').textContent())
      .toBe('Another hint')
    await expect
      .poll(() => blockTextKeys(overlay, 'data-test-outdated'))
      .toEqual(['hint'])

    await hint.locator('[data-test="block-text-confirm"]').click()
    expect(await blockTextKeys(overlay, 'data-test-outdated')).toEqual([])
    expect(await blockTextKeys(overlay, 'data-test-confirmed')).toEqual([
      'hint',
    ])

    // Saved as it is.
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await closeComplexOption(page, 'composition')
    expect((await stored).items).toEqual([
      { uuid: COMPOSITION, name: compositionText('hint'), value: german },
    ])
    await expect.poll(() => blockOutdated(page)).toEqual([])
    expect(await outdatedTexts(page)).toEqual([])
  })
})
