import type { Locator, Page } from 'playwright-core'
import {
  buildCsv,
  type CsvRow,
} from '../../../src/runtime/editor/features/translations/CsvDialog/csv'
import { buildPo } from '../../../src/runtime/editor/features/translations/CsvDialog/po'
import { openAppMenu, appMenuButton } from './menu'
import { dialog } from './overlays'
import { waitForEditorReady } from './session'

/**
 * Switch to the translation in `langcode` with the toolbar's language switcher
 * and wait for its editor. The switcher is a dropdown (opened by its toggle) or
 * inline buttons; the option's `data-test` is the same in both.
 *
 * The switcher navigates inside the app: the old editor stays mounted, and
 * stays `window.__BLOKKLI__.app`, until the translation's replaces it. So wait
 * for another app whose layout is in the document before its init overlay.
 */
export async function switchLanguage(
  page: Page,
  langcode: string,
): Promise<void> {
  const previous = await page.evaluateHandle(() => window.__BLOKKLI__!.app!)
  const toggle = page.locator('[data-test="language-switcher-toggle"]')
  if ((await toggle.count()) > 0) {
    await toggle.click()
  }
  await page
    .locator(`[data-test="language-switcher-option-${langcode}"]`)
    .click()
  await page.waitForFunction((previous) => {
    const app = window.__BLOKKLI__?.app
    return (
      !!app && app !== previous && !!app.ui.mainLayoutElement.value?.isConnected
    )
  }, previous)
  await previous.dispose()
  await waitForEditorReady(page)
}

/**
 * Open the batch-translate dialog via the app menu and wait until its fields
 * table has rows (the loading spinner, inside the same section, has
 * resolved: Drupal loads the texts with a query).
 */
export async function openTranslateDialog(page: Page): Promise<void> {
  await openAppMenu(page)
  await appMenuButton(page, 'translations').click()
  await dialog(page, 'translations-translate').waitFor({ state: 'visible' })
  await page
    .locator(
      '[data-test="translations-batch-fields"] [data-test="translations-batch-row"]',
    )
    .first()
    .waitFor({ state: 'visible' })
}

/** A block's texts by key: `<field>:<key>`. */
export type BlockTexts = {
  uuid: string
  field: string
  keys: string[]
}

/** The translate workbench's row of a text of a block. */
export function batchTextRow(
  page: Page,
  texts: Pick<BlockTexts, 'uuid' | 'field'>,
  key: string,
): Locator {
  return page.locator(
    `[data-test="translations-batch-row"][data-test-key="${texts.uuid}:${texts.field}:${key}"]`,
  )
}

/**
 * The keys of a block's texts whose rows in the translate workbench are
 * shown, selected or marked outdated, in the order of `texts.keys`.
 */
export async function batchTextKeys(
  page: Page,
  texts: BlockTexts,
  state: 'shown' | 'selected' | 'outdated',
): Promise<string[]> {
  const keys: string[] = []
  for (const key of texts.keys) {
    const row = batchTextRow(page, texts, key)
    if ((await row.count()) === 0) {
      continue
    }
    const matches =
      state === 'shown' ||
      (state === 'selected'
        ? await row
            .locator('[data-test="translations-batch-row-checkbox"]')
            .isChecked()
        : (await row
            .locator('[data-test="translations-batch-row-outdated"]')
            .count()) > 0)
    if (matches) {
      keys.push(key)
    }
  }
  return keys
}

/** Opens the translate workbench and waits for the rows of a block's texts. */
export async function openTranslateDialogFor(
  page: Page,
  texts: BlockTexts,
): Promise<void> {
  await openTranslateDialog(page)
  for (const key of texts.keys) {
    await batchTextRow(page, texts, key).waitFor({ state: 'visible' })
  }
}

/** Closes the translate workbench without applying anything. */
export async function closeTranslateDialog(page: Page): Promise<void> {
  const workbench = dialog(page, 'translations-translate')
  await workbench.locator('[data-test="dialog-cancel"]').click()
  await workbench.waitFor({ state: 'hidden' })
}

/**
 * Open the CSV/PO import-export dialog by clicking the Banner's Import/export
 * button (translating mode only) and wait until the Export tab's loaded data
 * is visible. The dialog opens in `export` mode by default — for import,
 * follow up with `switchToCsvImportTab`.
 */
export async function openCsvExportDialog(page: Page): Promise<void> {
  await page.locator('[data-test="translations-banner-csv"]').click()
  await dialog(page, 'translations-csv').waitFor({ state: 'visible' })
  await page
    .locator('[data-test="translations-csv-export-loaded"]')
    .waitFor({ state: 'visible' })
}

/**
 * Switch the open CsvDialog to the Import tab. The Import component's
 * `onMounted` calls `triggerFileDialog()` to auto-open the OS file picker —
 * we register a one-shot no-op `filechooser` listener BEFORE the tab click so
 * Playwright absorbs that event instead of hanging. Tests then drive the file
 * input directly via `uploadTranslationsFile`.
 */
export async function switchToCsvImportTab(page: Page): Promise<void> {
  // Absorb the auto-opened file picker. `page.once('filechooser', …)` returns
  // immediately; the listener fires asynchronously when the tab click triggers
  // the Import component's mount.
  page.once('filechooser', () => {
    // no-op — files are set directly via setInputFiles
  })
  await dialog(page, 'translations-csv')
    .locator('[data-test-tab="import"]')
    .click()
}

export interface TranslationsFile {
  /** Filename — must end in `.csv` or `.po` (the Import component filters). */
  name: string
  /** File body as a string. */
  content: string
  /** MIME type; defaults to `text/csv` for `.csv` and `text/x-gettext` for `.po`. */
  mimeType?: string
}

/**
 * Upload a CSV or PO file to the open Import tab's hidden file input. Waits
 * until either the changes table (`-changes`) or the no-changes message
 * (`-no-changes`) becomes visible — i.e. the import has been processed.
 */
export async function uploadTranslationsFile(
  page: Page,
  file: TranslationsFile,
): Promise<void> {
  const mimeType =
    file.mimeType ?? (file.name.endsWith('.po') ? 'text/x-gettext' : 'text/csv')
  await page
    .locator('[data-test="translations-csv-import-file"]')
    .setInputFiles({
      name: file.name,
      mimeType,
      buffer: Buffer.from(file.content, 'utf-8'),
    })
  // Wait until processing has completed (changes table or no-changes message).
  await page
    .locator(
      '[data-test="translations-csv-import-changes"], [data-test="translations-csv-import-no-changes"]',
    )
    .first()
    .waitFor({ state: 'visible' })
}

export interface CapturedDownload {
  filename: string
  content: string
}

/**
 * Trigger a download and return its filename + utf-8 content. Wraps
 * `page.waitForEvent('download')` plus reading the temp file Playwright
 * downloads to. The trigger function must initiate the download (e.g. click
 * the download button); the listener is registered before it runs.
 */
export async function captureDownload(
  page: Page,
  trigger: () => Promise<void>,
): Promise<CapturedDownload> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    trigger(),
  ])
  const path = await download.path()
  if (!path) {
    throw new Error(
      `Download for "${download.suggestedFilename()}" returned no path — Playwright failed to save the file.`,
    )
  }
  const fs = await import('node:fs/promises')
  const content = await fs.readFile(path, 'utf-8')
  return { filename: download.suggestedFilename(), content }
}

/**
 * Build a single-language CSV body matching the editor's expected format:
 * `key,source,translation` header. Routes through the runtime's
 * `buildCsv` (Papa.unparse) so the bytes match what the Export component
 * generates / what the Import component parses.
 */
export function buildSingleLangCsv(rows: CsvRow[]): string {
  return buildCsv(rows)
}

/**
 * Build a PO file body via the runtime's `buildPo` (the same helper Export
 * uses) — guarantees the import test exercises the EXACT format the editor
 * round-trips. `Language` header comes from `langcode`.
 */
export function buildPoFixture(rows: CsvRow[], langcode: string): string {
  return buildPo(rows, langcode)
}
