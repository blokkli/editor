import { setup } from '@nuxt/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Frame, Page } from 'playwright-core'
import { openSidebar } from '../../support/sidebar'
import { getPreviewFrame } from '../../support/preview'
import { isBlockMuted } from '../../support/blocks'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

/**
 * The preview shows the page as visitors see it: it leaves out the blocks that
 * the page hides, while the editor shows them muted. On the page "Hidden
 * blocks" (content/nodes/hidden-blocks.yml): a text to be published in five
 * days, and the second of two links in a call to action, unpublished.
 *
 * The call to action counts its links with queryBlocks(). With one link it
 * isn't a list, and its links field has no top border.
 */

const EDITOR_PATH = editorPath('/en/hidden-blocks', 'hidden-blocks')
const TEXT = seedUuid('paragraph', 'hidden-blocks-text')
const SCHEDULED_TEXT = seedUuid('paragraph', 'hidden-blocks-scheduled-text')
const CALL_TO_ACTION = seedUuid('paragraph', 'hidden-blocks-call-to-action')
const LINK = seedUuid('paragraph', 'hidden-blocks-link')
const UNPUBLISHED_LINK = seedUuid('paragraph', 'hidden-blocks-unpublished-link')

/** How many elements of the block with `uuid` the preview renders. */
function renderedInPreview(frame: Frame, uuid: string): Promise<number> {
  return frame.locator(`[data-bk-uuid="${uuid}"]`).count()
}

describe('The responsive preview', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let frame: Frame

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', EDITOR_PATH)
    await openSidebar(page, 'mobile-preview')
    frame = await getPreviewFrame(page)
    // Rendered together with the hidden blocks, if the preview renders them.
    await frame.locator(`[data-bk-uuid="${LINK}"]`).waitFor()
  })

  afterAll(async () => {
    await page.close()
  })

  test('the editor shows the hidden blocks muted', async () => {
    expect(await isBlockMuted(page, SCHEDULED_TEXT)).toBe(true)
    expect(await isBlockMuted(page, UNPUBLISHED_LINK)).toBe(true)
    expect(await isBlockMuted(page, TEXT)).toBe(false)
  })

  test('leaves out a block that is not published', async () => {
    expect(await renderedInPreview(frame, TEXT)).toBe(1)
    expect(await renderedInPreview(frame, SCHEDULED_TEXT)).toBe(0)
  })

  test('leaves out a nested block that is not published', async () => {
    expect(await renderedInPreview(frame, LINK)).toBe(1)
    expect(await renderedInPreview(frame, UNPUBLISHED_LINK)).toBe(0)
  })

  test('queryBlocks() leaves out a block that is not published', async () => {
    const links = frame.locator(`[data-bk-uuid="${CALL_TO_ACTION}"] ul`).first()
    await expect
      .poll(() => links.getAttribute('class'))
      .not.toContain('border-t')
  })
})
