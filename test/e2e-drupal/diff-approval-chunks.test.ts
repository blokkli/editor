import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Page, Locator } from 'playwright-core'
import { addBlock } from './support/blocks'
import {
  applyChunkFieldDiff,
  applyDiff,
  cancelDiff,
  diffPanel,
  diffRows,
  diffSegmentRow,
  rejectDiffSegment,
} from './support/diff'
import { openSidebar } from './support/sidebar'
import { editableState, blockHost, storedFieldValue } from './support/editable'
import { nextMutation } from './support/mutations'
import { resetSandbox, sandboxHost, workerSandbox } from './support/sandbox'
import { editorPath, openEditor } from './support/session'

/** A text, added to the page's paragraphs field. */
const TEXT = { bundle: 'text', fieldName: 'field_paragraphs' }

/**
 * Chunk-level DiffApproval: a rewrite on a markup field that contains multiple
 * top-level blocks (and a `<ul>`) should be reviewable chunk-by-chunk.
 *
 * Each test adds its own `text` paragraph on the page "Empty" so per-test
 * state doesn't bleed. Its `field_text` is a `frame` field;
 * `applyChunkFieldDiff` seeds it with the test's `before` value (stored in
 * Drupal) before opening the DiffApproval, so the segment count is
 * deterministic.
 *
 * Verification is against the editable's rendered text after apply. Drupal
 * renders the value through its text format, so only the rendered plain text
 * is meaningful here — the STORED value is asserted separately via
 * `storedFieldValue`, which is what a partial accept actually writes back.
 */
describe('DiffApproval chunk-level approval', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  function highlightItems(): Locator {
    return page.locator('[data-test="diff-approval-highlight-item"]')
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
    )
    await openSidebar(page, 'test-cases')
  })

  afterAll(async () => {
    await page.close()
  })

  test('shows one rectangle per atomic chunk for a markup rewrite', async () => {
    const uuid = (await addBlock(page, TEXT))!
    const host = await blockHost(page, uuid)

    const before =
      '<p>Intro</p><ul><li>Bullet A</li><li>Bullet B</li><li>Bullet C</li></ul><p>Outro</p>'
    const after =
      '<p>New intro</p><ul><li>Bullet A new</li><li>Bullet B new</li><li>Bullet C new</li></ul><p>New outro</p>'

    const done = applyChunkFieldDiff(page, {
      fieldName: 'field_text',
      uuid,
      before,
      after,
    })

    await diffPanel(page).waitFor()

    // 5 chunks: <p>Intro</p>, three <li>, <p>Outro</p>. The <ul> wrapper is
    // not toggleable — it's structure, not a choice.
    await expect.poll(() => highlightItems().count()).toBe(5)
    expect(await highlightItems().first().getAttribute('data-test-kind')).toBe(
      'segment',
    )

    // The list has a row per chunk, in the text's order, each with its own
    // change: what goes and what comes.
    expect(
      await diffRows(page).evaluateAll((rows) =>
        rows.map((row) => row.getAttribute('data-test-key')),
      ),
    ).toEqual(['0:0', '0:1/0', '0:1/1', '0:1/2', '0:2'])
    const second = diffSegmentRow(page, '1/1')
    expect(await second.getAttribute('data-test-kind')).toBe('segment')
    expect(await second.textContent()).toContain('Bullet B')
    expect(await second.textContent()).not.toContain('Bullet A')
    expect((await second.locator('ins').allTextContents()).join('')).toContain(
      'new',
    )
    expect(await second.locator('del').count()).toBe(0)
    const intro = diffSegmentRow(page, '0')
    expect((await intro.locator('del').allTextContents()).join('')).toContain(
      'Intro',
    )

    await cancelDiff(page)
    const { applied } = await done
    expect(applied).toBe(false)
    expect((await editableState(page, 'field_text', host))?.text).toContain(
      'Bullet A',
    )
  })

  test('rejecting one <li> persists the hybrid: original bullet, new everything else', async () => {
    const uuid = (await addBlock(page, TEXT))!
    const host = await blockHost(page, uuid)

    const before =
      '<p>Intro</p><ul><li>Bullet A</li><li>Bullet B</li><li>Bullet C</li></ul><p>Outro</p>'
    const after =
      '<p>New intro</p><ul><li>Bullet A new</li><li>Bullet B new</li><li>Bullet C new</li></ul><p>New outro</p>'

    const done = applyChunkFieldDiff(page, {
      fieldName: 'field_text',
      uuid,
      before,
      after,
    })

    await diffPanel(page).waitFor()
    await expect.poll(() => highlightItems().count()).toBe(5)

    // Reject the middle <li> — segment id "1/1" (top-level block 1 is the
    // <ul>, child 1 is the second <li>).
    await rejectDiffSegment(page, '1/1')

    const stored = nextMutation(page, 'pbUpdateFieldValue')
    await applyDiff(page)
    const { applied } = await done
    expect(applied).toBe(true)
    await stored

    // After apply: New intro, new A, ORIGINAL B, new C, new outro.
    await expect
      .poll(async () => (await editableState(page, 'field_text', host))?.text)
      .toContain('New intro')
    const textAfter =
      (await editableState(page, 'field_text', host))?.text ?? ''
    expect(textAfter).toContain('New intro')
    expect(textAfter).toContain('Bullet A new')
    expect(textAfter).toContain('Bullet B') // original kept
    expect(textAfter).not.toContain('Bullet B new') // rejection landed
    expect(textAfter).toContain('Bullet C new')
    expect(textAfter).toContain('New outro')

    // The rendered check above cannot see what was actually persisted. A
    // partial accept is the one path that still reassembles the field from
    // parsed DOM, so assert the STORED markup exactly: the rejected <li> keeps
    // its original text and nothing picked up Drupal's rendered markup.
    expect(await storedFieldValue(page, uuid, 'field_text')).toBe(
      '<p>New intro</p><ul><li>Bullet A new</li><li>Bullet B</li><li>Bullet C new</li></ul><p>New outro</p>',
    )
  })
})
