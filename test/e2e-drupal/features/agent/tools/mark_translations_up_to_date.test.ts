import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { runAgentTool } from '../../../support/agent'
import { countMutations, nextMutation } from '../../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import { editorPath, openEditor } from '../../../support/session'
import { openSidebar } from '../../../support/sidebar'
import { undo } from '../../../support/toolbar'

/** The text of the page "Waste collection", whose German is outdated. */
const TEXT = seedUuid('paragraph', 'waste-collection-text')

/** The languages in which the editor marks the text's translation as outdated. */
const marks = (page: Page) =>
  page.evaluate(
    (uuid) =>
      window.__BLOKKLI__!.app!.blocks.getBlock(uuid)?.outdatedTranslations ??
      [],
    TEXT,
  )

/** Whether the page's read marks the text's translation as outdated. */
async function readsAsOutdated(page: Page): Promise<boolean> {
  const { content } = await runAgentTool(page, 'get_all_page_content', {})
  const text = content.field_paragraphs?.find(({ uuid }) => uuid === TEXT)
  expect(text).toBeDefined()
  return 'translationOutdated' in text!
}

/**
 * The editor marks a paragraph's translation as outdated when its text
 * changes in the page's source language, and only somebody's word clears the
 * mark: "Mark as up-to-date". The agent sees the mark in what it reads of the
 * page, and clears it with a tool of its own once the user asks for it.
 *
 * Page lifecycle: the German translation of the page "Waste collection"
 * (content/nodes/waste-collection.yml), whose text is marked as outdated
 * (`outdated: [de]`). The tests run in their order: the mark is there, is
 * cleared, stays cleared, and comes back with an undo.
 */
describe('agent: mark_translations_up_to_date', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/de/kehrichtabfuhr', 'waste-collection'),
    )
    await page.waitForFunction(
      () => window.__BLOKKLI__?.app?.state.editMode.value === 'translating',
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  test("the page's read says which translations are marked as outdated", async () => {
    expect(await marks(page)).toEqual(['de'])
    expect(await readsAsOutdated(page)).toBe(true)
  })

  test('refuses a paragraph that is not on the page', async () => {
    const sent = countMutations(page, 'pbClearOutdatedTranslation')
    const result = await runAgentTool(page, 'mark_translations_up_to_date', {
      uuids: ['00000000-0000-4000-8000-000000000000'],
    })
    expect(result).toMatchObject({
      error: 'Paragraph not found: 00000000-0000-4000-8000-000000000000',
    })
    expect(sent()).toBe(0)
  })

  test('clears the mark of the language that is edited', async () => {
    const cleared = nextMutation(page, 'pbClearOutdatedTranslation')
    const result = await runAgentTool(page, 'mark_translations_up_to_date', {
      uuids: [TEXT],
    })
    expect(await cleared).toMatchObject({ uuids: [TEXT], langcode: 'de' })
    expect(result).toMatchObject({ success: true, markedUpToDate: [TEXT] })
    expect(result).not.toHaveProperty('wereNotOutdated')

    await expect.poll(() => marks(page)).toEqual([])
    expect(await readsAsOutdated(page)).toBe(false)
  })

  test('says that nothing is marked, and changes nothing', async () => {
    const sent = countMutations(page, 'pbClearOutdatedTranslation')
    const result = await runAgentTool(page, 'mark_translations_up_to_date', {
      uuids: [TEXT],
    })
    expect(result).toMatchObject({
      error: expect.stringContaining('is marked as outdated'),
    })
    expect(sent()).toBe(0)
  })

  // The mark can't be found again once it is cleared: the history is the
  // only way back.
  test('is one change that the user can undo', async () => {
    await undo(page)
    await expect.poll(() => marks(page)).toEqual(['de'])
  })
})
