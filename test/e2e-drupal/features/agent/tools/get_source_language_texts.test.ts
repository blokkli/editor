import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { runAgentTool, runComponentTool } from '../../../support/agent'
import { nextMutation } from '../../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor } from '../../../support/session'
import { openSidebar } from '../../../support/sidebar'

/** The page "Notices": three paragraphs in English only, one with a German title. */
const FIRST = seedUuid('paragraph', 'notices-first-title')
const SECOND = seedUuid('paragraph', 'notices-second-title')
const TEXT = seedUuid('paragraph', 'notices-text')
const TRANSLATED = seedUuid('paragraph', 'notices-translated-title')

/** The text of the page "Waste collection", whose German is outdated. */
const OUTDATED = seedUuid('paragraph', 'waste-collection-text')

/** Waits until the editor has the mode that the page is opened in. */
async function inMode(page: Page, mode: string) {
  await page.waitForFunction(
    (mode) => window.__BLOKKLI__?.app?.state.editMode.value === mode,
    mode,
  )
  await openSidebar(page, 'test-cases')
}

/**
 * Every read of the agent returns the texts of the language that is open.
 * While a translation is open, this tool returns the texts of the page's
 * source language, each beside its translation: to compare the two, or to say
 * what the source says.
 *
 * Page lifecycle: four pages, opened once. As an editor, the German
 * translations of "Notices" (content/nodes/notices.yml) and "Waste
 * collection" (waste-collection.yml). As a reviewer, whose editor is
 * read-only, "Headings" (headings.yml) in German and in English, its source
 * language. The test that writes a translation runs last on its page.
 */
describe('agent: get_source_language_texts', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let notices: Page
  let waste: Page
  let source: Page
  let reviewed: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    ;[notices, waste, source, reviewed] = await Promise.all([
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/de/mitteilungen', 'notices'),
      ),
      openEditor(
        sandbox,
        'Anna Keller',
        editorPath('/de/kehrichtabfuhr', 'waste-collection'),
      ),
      openEditor(
        sandbox,
        'Marc Brunner',
        editorPath('/en/headings', 'headings'),
      ),
      openEditor(sandbox, 'Marc Brunner', editorPath('/de/titel', 'headings')),
    ])
    await Promise.all([
      inMode(notices, 'translating'),
      inMode(waste, 'translating'),
      inMode(source, 'readonly'),
      inMode(reviewed, 'readonly'),
    ])
  })

  afterAll(async () => {
    await Promise.all(
      [notices, waste, source, reviewed].map((page) => page.close()),
    )
  })

  test("returns each text of the source language beside the translation's", async () => {
    const result = await runAgentTool(notices, 'get_source_language_texts', {})
    expect(result).toMatchObject({ sourceLanguage: 'en', language: 'de' })
    expect(result.texts[TRANSLATED]).toEqual({
      field_title: {
        source: 'Translated notice',
        translation: 'Übersetzte Mitteilung',
      },
    })
  })

  test('says that a field has no translation, in place of a text', async () => {
    const { texts } = await runAgentTool(
      notices,
      'get_source_language_texts',
      {},
    )
    expect(texts[FIRST]).toEqual({
      field_title: { source: 'First notice', untranslated: true },
    })
    expect(texts[SECOND]).toEqual({
      field_title: { source: 'Second notice', untranslated: true },
    })
    expect(texts[TEXT]).toEqual({
      field_text: {
        source: '<p>A notice in English only.</p>',
        untranslated: true,
      },
    })
  })

  test('returns only the texts of the paragraphs that are named', async () => {
    const { texts } = await runAgentTool(notices, 'get_source_language_texts', {
      uuids: [SECOND, TRANSLATED],
    })
    expect(Object.keys(texts).sort()).toEqual([SECOND, TRANSLATED].sort())
  })

  test('refuses a paragraph that is not on the page', async () => {
    const result = await runAgentTool(notices, 'get_source_language_texts', {
      uuids: ['00000000-0000-4000-8000-000000000000'],
    })
    expect(result).toMatchObject({
      error: 'Paragraph not found: 00000000-0000-4000-8000-000000000000',
    })
  })

  test('marks a translation that the editor marks as outdated', async () => {
    const { texts } = await runAgentTool(waste, 'get_source_language_texts', {
      uuids: [OUTDATED],
    })
    expect(texts).toEqual({
      [OUTDATED]: {
        field_text: {
          source:
            '<p>Household waste is collected every Tuesday and Friday.</p>',
          translation: '<p>Der Hauskehricht wird jeden Dienstag abgeholt.</p>',
          translationOutdated: true,
        },
      },
    })
  })

  test("has the page's own texts under the page's UUID", async () => {
    const entityUuid = await waste.evaluate(
      () => window.__BLOKKLI__!.app!.context.value.entityUuid,
    )
    const { texts } = await runAgentTool(waste, 'get_source_language_texts', {
      uuids: [entityUuid],
    })
    expect(texts).toEqual({
      [entityUuid]: {
        title: { source: 'Waste collection', translation: 'Kehrichtabfuhr' },
      },
    })
  })

  // A reviewer can't change the page, and reads its translation all the same.
  test('returns the texts of the paragraphs inside a named one, also to a reviewer', async () => {
    const columns = await reviewed.evaluate(() => {
      const app = window.__BLOKKLI__!.app!
      return app.state
        .getAllUuids()
        .find((uuid) => app.blocks.getBlock(uuid)?.bundle === 'columns')
    })
    expect(columns).toBeDefined()

    const { texts } = await runAgentTool(
      reviewed,
      'get_source_language_texts',
      { uuids: [columns!] },
    )
    expect(
      Object.values(texts)
        .map((fields) => fields.field_title)
        .sort((a, b) => a!.source.localeCompare(b!.source)),
    ).toEqual([
      {
        source: 'For everyone in the columns',
        translation: 'Für alle in den Spalten',
      },
      {
        source: 'Only in German in the columns',
        translation: 'Nur auf Deutsch in den Spalten',
      },
    ])
  })

  // An editor's page in its source language is in the mode "editing", which
  // the tool isn't for. A read-only editor has the same mode for both.
  test('says that the page is open in its source language', async () => {
    const result = await runAgentTool(source, 'get_source_language_texts', {})
    expect(result).toMatchObject({
      error: expect.stringContaining('open in its source language ("en")'),
    })
  })

  // Last on its page: it gives the first notice a translation.
  test('returns a translation that was written since', async () => {
    const written = nextMutation(notices, 'pbBulkUpdateFieldValues')
    await runComponentTool(notices, 'update_text_fields', {
      updates: [
        { uuid: FIRST, fieldName: 'field_title', value: 'Erste Mitteilung' },
      ],
      requireApproval: false,
    })
    await written

    const { texts } = await runAgentTool(notices, 'get_source_language_texts', {
      uuids: [FIRST],
    })
    expect(texts).toEqual({
      [FIRST]: {
        field_title: {
          source: 'First notice',
          translation: 'Erste Mitteilung',
        },
      },
    })
  })
})
