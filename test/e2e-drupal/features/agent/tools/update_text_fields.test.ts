import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page } from 'playwright-core'
import { openSidebar } from '../../../support/sidebar'
import { runComponentTool } from '../../../support/agent'
import {
  blockHost,
  waitForEditableText,
  plaintextEditor,
  editableOverlay,
  editableText,
} from '../../../support/editable'
import { messageTexts } from '../../../support/overlays'
import { applyDiff, editDiff } from '../../../support/diff'
import type { BatchRewriteResult } from '../../../../../src/modules/agent/runtime/app/tools/update_text_fields/index'
import { countMutations, nextMutation } from '../../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor } from '../../../support/session'

// The title of the page "Blocks" (content/nodes/blocks.yml): a plain field, so
// the plaintext editor opens.
const TITLE = seedUuid('paragraph', 'first-title')
const TEXT = seedUuid('paragraph', 'first-text')
// "<p>Second text.</p>": the text of the searches that find nothing.
const SECOND = seedUuid('paragraph', 'second-text')

/**
 * E2E for the `update_text_fields` component tool driven through its real
 * approval UI (via the `runComponentTool` test seam — no LLM/WebSocket loop).
 *
 * Focus: the manual-edit feedback loop. When the user revises a suggestion in
 * the approval UI before applying, the tool result must carry the revision in
 * `editedByUser` and the `agentMessage` must tell the agent to calibrate.
 * The baseline case pins that a plain acceptance reports neither.
 *
 * Applying stores the values in Drupal (`pbBulkUpdateFieldValues`); the
 * editor then renders what Drupal returns.
 *
 * Page lifecycle: one editor page with the `test-cases` sidebar open. The
 * tests change the same title, each to its own value. The line endings have a
 * text of their own, and so have the searches that find nothing.
 */
describe('agent: update_text_fields', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH)
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  test('a manually edited suggestion is applied and reported to the agent', async () => {
    const host = await blockHost(page, TITLE)

    const done = runComponentTool<BatchRewriteResult>(
      page,
      'update_text_fields',
      {
        updates: [
          { uuid: TITLE, fieldName: 'field_title', value: 'Suggested title' },
        ],
      },
    )
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    await editDiff(page)
    const overlay = editableOverlay(page)
    await overlay.waitFor({ state: 'visible' })
    // Seeded with the tool's suggestion.
    await expect
      .poll(() => plaintextEditor(page).inputValue())
      .toBe('Suggested title')

    await plaintextEditor(page).fill('Revised title')
    await page.keyboard.press('Enter')
    await overlay.waitFor({ state: 'detached' })

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    const result = await done

    expect(result.acceptedCount).toBe(1)
    expect(result.editedByUser?.[TITLE]?.field_title?.value).toBe(
      'Revised title',
    )
    expect(result.agentMessage).toContain('manually revised')
    expect(result.agentMessage).toContain('Revised title')

    expect((await stored).items).toEqual([
      { uuid: TITLE, name: 'field_title', value: 'Revised title' },
    ])
    await waitForEditableText(page, 'field_title', host, 'Revised title')
  })

  test('accepting without editing reports no editedByUser', async () => {
    const host = await blockHost(page, TITLE)

    const done = runComponentTool<BatchRewriteResult>(
      page,
      'update_text_fields',
      {
        updates: [
          {
            uuid: TITLE,
            fieldName: 'field_title',
            value: 'Accepted as suggested',
          },
        ],
      },
    )
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    const result = await done

    expect(result.acceptedCount).toBe(1)
    expect(result.editedByUser).toBeUndefined()

    expect((await stored).items).toEqual([
      { uuid: TITLE, name: 'field_title', value: 'Accepted as suggested' },
    ])
    await waitForEditableText(
      page,
      'field_title',
      host,
      'Accepted as suggested',
    )
  })

  test('a value that Drupal rejects ends the tool with an error', async () => {
    const host = await blockHost(page, TITLE)
    const before = await editableText(page, 'field_title', host)

    // A title takes 255 characters.
    const done = runComponentTool<{ error?: string }>(
      page,
      'update_text_fields',
      {
        updates: [
          { uuid: TITLE, fieldName: 'field_title', value: 'a'.repeat(256) },
        ],
      },
    )
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    const rejected = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    await rejected
    const result = await done

    // What the agent gets names the paragraph and the field, and says that
    // nothing was written. Not "1 change applied".
    expect(result.error).toContain('255')
    expect(result.error).toContain(`field_title.0.value (paragraph ${TITLE})`)
    expect(result.error).toContain('None of the values were written.')
    expect(result).not.toHaveProperty('acceptedCount')

    // The title is as it was, and the editor shows no message of its own: the
    // conversation shows the error.
    await waitForEditableText(page, 'field_title', host, before)
    expect(await messageTexts(page)).toEqual([])
  })

  test('a text with Windows line endings keeps them', async () => {
    const run = async (params: Record<string, unknown>) => {
      const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
      const done = runComponentTool<BatchRewriteResult>(
        page,
        'update_text_fields',
        params,
      )
      await applyDiff(page)
      expect((await done).acceptedCount).toBeGreaterThan(0)
      return (await stored).items
    }
    const field = { uuid: TEXT, fieldName: 'field_text' }

    // As Drupal's forms save it.
    await run({
      updates: [
        {
          ...field,
          value: '<ul>\r\n<li>One</li>\r\n<li>Two</li>\r\n</ul>',
        },
      ],
    })
    // The model writes line feeds.
    expect(
      await run({
        operations: [{ ...field, search: '<li>Two</li>\n', replace: '' }],
      }),
    ).toEqual([
      {
        uuid: TEXT,
        name: 'field_text',
        value: '<ul>\r\n<li>One</li>\r\n</ul>',
      },
    ])
  })

  // A search that isn't in the field changes nothing, which the result used
  // to report as "the requested values already matched": no change was
  // needed. One was meant, and the model has to know which search to correct.
  test('a search that is not in the text fails the call, and names the operation', async () => {
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')

    const result = await runComponentTool<{ error?: string }>(
      page,
      'update_text_fields',
      {
        operations: [
          {
            uuid: SECOND,
            fieldName: 'field_text',
            search: 'Words that are not there',
            replace: 'Other words',
          },
        ],
      },
    )

    expect(result.error).toContain('Nothing was changed')
    expect(result.error).toContain(
      `operations.0 ("${SECOND}" field_text, search "Words that are not there")`,
    )
    expect(result).not.toHaveProperty('acceptedCount')
    expect(writes()).toBe(0)
  })

  test('an operation that finds nothing is named beside the change of the others', async () => {
    const done = runComponentTool<BatchRewriteResult>(
      page,
      'update_text_fields',
      {
        operations: [
          {
            uuid: SECOND,
            fieldName: 'field_text',
            search: 'Second',
            replace: 'Another',
          },
          {
            uuid: SECOND,
            fieldName: 'field_text',
            search: 'Words that are not there',
            replace: 'Other words',
          },
        ],
      },
    )
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    const result = await done

    expect(result.acceptedCount).toBe(1)
    expect(result.agentMessage).toContain(
      '1 operation(s) found nothing to replace and are not part of the change',
    )
    expect(result.agentMessage).toContain(
      `operations.1 ("${SECOND}" field_text, search "Words that are not there")`,
    )
    expect((await stored).items).toEqual([
      { uuid: SECOND, name: 'field_text', value: '<p>Another text.</p>' },
    ])
  })

  test('a replacement by the same words is no change, and no error', async () => {
    const result = await runComponentTool<
      BatchRewriteResult & { error?: string }
    >(page, 'update_text_fields', {
      operations: [
        {
          uuid: SECOND,
          fieldName: 'field_text',
          search: 'text',
          replace: 'text',
        },
      ],
    })

    expect(result.error).toBeUndefined()
    expect(result.acceptedCount).toBe(0)
    expect(result.agentMessage).toContain('already matched')
  })
})
