import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { cancelDiff } from '../../support/diff'
import { editableElement } from '../../support/editable'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor } from '../../support/session'

// The first two paragraphs of the page "Blocks" (content/nodes/blocks.yml).
const TITLE = seedUuid('paragraph', 'first-title')
const TEXT = seedUuid('paragraph', 'first-text')

/**
 * From now on the page gets a rewrite's stream up to the end of its first
 * field, and the rest once the test sends the event `e2e:release`.
 */
async function holdStream(page: Page): Promise<void> {
  await page.evaluate(() => {
    const original = window.fetch
    window.fetch = async (input, init) => {
      const response = await original(input, init)
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url
      if (!url.includes('/api/blokkli/agent/stream')) return response

      const text = await response.text()
      const split = text.indexOf(
        'event: field_start',
        text.indexOf('field_end'),
      )
      const encoder = new TextEncoder()
      const released = new Promise<void>((resolve) =>
        window.addEventListener('e2e:release', () => resolve(), { once: true }),
      )
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(encoder.encode(text.slice(0, split)))
          await released
          controller.enqueue(encoder.encode(text.slice(split)))
          controller.close()
        },
      })
      return new Response(body, {
        status: response.status,
        headers: response.headers,
      })
    }
  })
}

/**
 * While the agent rewrites texts, the page shows the new ones where they are,
 * as they come; then the approval shows what changed, and a cancelled one
 * leaves the page as it was.
 *
 * Page lifecycle: one page, for its script. Nothing is stored.
 */
describe('agent: the page during a rewrite', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
      mockScript: [
        { type: 'routing', tools: ['delegate_text_rewrite'] },
        {
          type: 'agent',
          content: [
            {
              type: 'tool_use',
              id: 'tu_rewrite',
              name: 'delegate_text_rewrite',
              input: {
                request: { template: 'rewrite', instruction: 'Rewrite them.' },
                fields: [
                  { uuid: TITLE, fieldName: 'field_title' },
                  { uuid: TEXT, fieldName: 'field_text' },
                ],
              },
            },
          ],
        },
        {
          type: 'stream',
          content:
            '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten title\n[[[FIELD:1]]]\n[[[FULL]]]\n<p>A <strong>new</strong> text.</p>',
        },
        { type: 'agent', content: [{ type: 'text', text: 'As you wish.' }] },
      ],
    })
  })

  afterAll(async () => {
    await page.close()
  })

  it('shows each new text in place as it comes, then the diff', async () => {
    const title = editableElement(page, TITLE, 'field_title')
    const text = editableElement(page, TEXT, 'field_text')
    const before = {
      title: await title.innerHTML(),
      text: await text.innerHTML(),
    }
    await openAgentPanel(page)
    await holdStream(page)
    await submitAgentPrompt(page, 'Rewrite both.')

    // The title is written, the text not yet.
    await expect
      .poll(async () => (await title.textContent())?.trim())
      .toBe('Rewritten title')
    expect(await title.locator('ins, del').count()).toBe(0)
    expect(await text.innerHTML()).toBe(before.text)
    const apply = page.locator('[data-test="diff-approval-apply"]')
    expect(await apply.count()).toBe(0)

    await page.evaluate(() => window.dispatchEvent(new Event('e2e:release')))
    await apply.waitFor({ state: 'visible' })
    await expect.poll(() => title.locator('ins').count()).toBeGreaterThan(0)
    await expect.poll(() => text.locator('ins').count()).toBeGreaterThan(0)

    await cancelDiff(page)
    await waitForAgentReply(page, 'As you wish.')
    await expect.poll(() => title.innerHTML()).toBe(before.title)
    await expect.poll(() => text.innerHTML()).toBe(before.text)
  })
})
