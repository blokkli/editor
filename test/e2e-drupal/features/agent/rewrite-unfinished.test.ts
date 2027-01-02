import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, describe, expect, it } from 'vitest'
import type {
  ClientMessage,
  MockScript,
  MockStreamEntry,
} from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { applyDiff, cancelDiff, diffPanel } from '../../support/diff'
import { countMutations, nextMutation } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor } from '../../support/session'

// The first three paragraphs of the page "Blocks" (content/nodes/blocks.yml).
const TITLE = seedUuid('paragraph', 'first-title')
const FIRST_TEXT = seedUuid('paragraph', 'first-text')
const SECOND_TEXT = seedUuid('paragraph', 'second-text')

// A stream that writes the title, and half of the first text.
const HALF =
  '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten title\n[[[FIELD:1]]]\n[[[FULL]]]\n<p>Half a te'

// A stream that leaves the title as it is (a patch that changes nothing), and
// writes half of the first text.
const UNCHANGED_THEN_HALF =
  '[[[FIELD:0]]]\n[[[SEARCH]]]\nFirst\n[[[REPLACE]]]\nFirst\n[[[FIELD:1]]]\n[[[FULL]]]\n<p>Half a te'

// A stream that writes all three fields.
const WHOLE =
  '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten title\n[[[FIELD:1]]]\n[[[FULL]]]\n<p>A new text.</p>\n[[[FIELD:2]]]\n[[[FULL]]]\n<p>Another new text.</p>'

/**
 * A conversation that asks for a rewrite of the three fields, gets `stream`
 * for it, and then replies.
 */
function rewriteScript(
  stream: Omit<MockStreamEntry, 'type'>,
  reply: string,
): MockScript {
  return [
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
              { uuid: FIRST_TEXT, fieldName: 'field_text' },
              { uuid: SECOND_TEXT, fieldName: 'field_text' },
            ],
          },
        },
      ],
    },
    { type: 'stream', ...stream },
    { type: 'agent', content: [{ type: 'text', text: reply }] },
  ]
}

/**
 * From now on the page gets a rewrite's stream only up to the end of its
 * second field, which is left out. Then the connection breaks (`error`), or
 * the stream just ends (`end`), as behind a proxy that closes it.
 */
async function breakStream(page: Page, how: 'error' | 'end'): Promise<void> {
  await page.evaluate((how) => {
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
      const first = text.indexOf('event: field_end')
      const second = text.indexOf('event: field_end', first + 1)
      const sent = new TextEncoder().encode(text.slice(0, second))
      let chunks = 0
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (chunks++ === 0) {
            controller.enqueue(sent)
          } else if (how === 'error') {
            controller.error(new TypeError('network error'))
          } else {
            controller.close()
          }
        },
      })
      return new Response(body, {
        status: response.status,
        headers: response.headers,
      })
    }
  }, how)
}

/**
 * The rewrite's texts come from a request of its own. A response that ends
 * early (at its output limit, or since the request fails) ends in the middle
 * of a field: that field has half a text, and the fields after it none.
 * Neither may be taken for rewritten: not by the user, who would approve half
 * a text, nor by the model, which would report a rewrite that didn't happen.
 * The fields that are complete are still offered.
 *
 * Page lifecycle: a page per test, for its script, and a fresh sandbox: a
 * title that one test stored would be no change in the next, which then has
 * nothing to offer.
 */
describe('agent: a rewrite whose response ends early', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page | undefined
  /** The results the editor sent for the model. */
  let results: Extract<ClientMessage, { type: 'tool_result' }>[]

  afterEach(async () => {
    await page?.close()
  })

  async function open(script: MockScript): Promise<Page> {
    resetSandbox(sandbox)
    const opened = await openEditor(
      sandbox,
      'Anna Keller',
      BLOCKS_EDITOR_PATH,
      {
        mockScript: script,
      },
    )
    results = []
    await interceptAgentSocket(opened, {
      fromEditor(message) {
        if (message.type === 'tool_result') results.push(message)
      },
    })
    await openAgentPanel(opened)
    return opened
  }

  it('offers the complete fields only when the response is cut off, and says which are missing', async () => {
    // The title is complete, the first text isn't, the second never came.
    page = await open(
      rewriteScript({ content: HALF, cutOff: true }, 'Two fields are left.'),
    )
    const firstText = page.locator(`[data-bk-uuid="${FIRST_TEXT}"]`).first()
    const before = await firstText.textContent()

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    // The approval says how many fields it doesn't offer, in its panel: the
    // conversation is behind it.
    const notice = diffPanel(page).locator(
      '[data-test="agent-rewrite-cut-off"]',
    )
    await notice.waitFor({ state: 'visible' })
    expect(await notice.getAttribute('data-test-count')).toBe('2')
    // The page shows the first text as it was, not half a new one.
    expect(await firstText.textContent()).toBe(before)

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    // Only the title is written, without the line break that separates it
    // from the next field in the stream.
    expect((await stored).items).toEqual([
      { uuid: TITLE, name: 'field_title', value: 'Rewritten title' },
    ])

    // The model is told, and gets to answer.
    await waitForAgentReply(page, 'Two fields are left.')
    expect(results).toHaveLength(1)
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain('reached its output limit')
    expect(told).toContain(`2 field(s) have no new text and are unchanged`)
    expect(told).toContain(FIRST_TEXT)
    expect(told).toContain(SECOND_TEXT)
  })

  it('fails when the response is cut off before a field is complete', async () => {
    page = await open(
      rewriteScript(
        { content: '[[[FIELD:0]]]\n[[[FULL]]]\nHalf a ti', cutOff: true },
        'Nothing came.',
      ),
    )
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await waitForAgentReply(page, 'Nothing came.')

    // Nothing was offered: the call failed, and its error names all three.
    expect(results).toHaveLength(1)
    const { error } = results[0]!
    expect(error).toContain('The rewrite produced no complete text.')
    expect(error).toContain('3 field(s) have no new text and are unchanged')
    for (const uuid of [TITLE, FIRST_TEXT, SECOND_TEXT]) {
      expect(error).toContain(uuid)
    }
    expect(
      await page
        .locator('[data-test="agent-tool"][data-test-status="error"]')
        .count(),
    ).toBe(1)
    expect(writes()).toBe(0)
  })

  it('offers the complete fields only when the request fails, and says which are missing', async () => {
    // The provider reports an error while it writes the first text.
    page = await open(
      rewriteScript({ content: HALF, error: 'Overloaded' }, 'Two failed.'),
    )
    const firstText = page.locator(`[data-bk-uuid="${FIRST_TEXT}"]`).first()
    const before = await firstText.textContent()

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    const notice = diffPanel(page).locator('[data-test="agent-rewrite-failed"]')
    await notice.waitFor({ state: 'visible' })
    expect(await notice.getAttribute('data-test-count')).toBe('2')
    expect(await firstText.textContent()).toBe(before)

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    const { items } = await stored
    expect(items.map((item) => [item?.uuid, item?.name])).toEqual([
      [TITLE, 'field_title'],
    ])

    await waitForAgentReply(page, 'Two failed.')
    expect(results).toHaveLength(1)
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain(
      'request failed before its response was complete (Overloaded)',
    )
    expect(told).toContain('2 field(s) have no new text and are unchanged')
    expect(told).toContain(FIRST_TEXT)
    expect(told).toContain(SECOND_TEXT)
  })

  it.each([
    ['the connection breaks', 'error', 'network error'],
    [
      'the stream ends without its end',
      'end',
      'The response ended before it was complete.',
    ],
  ] as const)(
    'offers the complete fields only when %s',
    async (_when, how, message) => {
      page = await open(rewriteScript({ content: WHOLE }, 'Two are left.'))
      await breakStream(page, how)

      await submitAgentPrompt(page, 'Rewrite the three fields.')
      await page
        .locator('[data-test="diff-approval-apply"]')
        .waitFor({ state: 'visible' })
      const notice = diffPanel(page).locator(
        '[data-test="agent-rewrite-failed"]',
      )
      await notice.waitFor({ state: 'visible' })
      expect(await notice.getAttribute('data-test-count')).toBe('2')

      // The user rejects the title: the model is told about the others too.
      await cancelDiff(page)
      await waitForAgentReply(page, 'Two are left.')
      expect(results).toHaveLength(1)
      const told = JSON.stringify(results[0]!.result)
      expect(told).toContain(
        `request failed before its response was complete (${message})`,
      )
      expect(told).toContain(FIRST_TEXT)
      expect(told).toContain(SECOND_TEXT)
      expect(told).not.toContain(`"${TITLE}" field_title`)
    },
  )

  it('offers the complete fields only when the provider declines the request, and says so', async () => {
    // The provider's safeguards stop the response while it writes the first
    // text.
    page = await open(
      rewriteScript({ content: HALF, refused: true }, 'Two were declined.'),
    )
    const firstText = page.locator(`[data-bk-uuid="${FIRST_TEXT}"]`).first()
    const before = await firstText.textContent()

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    const notice = diffPanel(page).locator(
      '[data-test="agent-rewrite-refused"]',
    )
    await notice.waitFor({ state: 'visible' })
    expect(await notice.getAttribute('data-test-count')).toBe('2')
    expect(await firstText.textContent()).toBe(before)

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    const { items } = await stored
    expect(items.map((item) => [item?.uuid, item?.name])).toEqual([
      [TITLE, 'field_title'],
    ])

    // The model is told not to ask again: the same request would be declined.
    await waitForAgentReply(page, 'Two were declined.')
    expect(results).toHaveLength(1)
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain('declined its request')
    expect(told).toContain("don't call delegate_text_rewrite again")
    expect(told).toContain('2 field(s) have no new text and are unchanged')
    expect(told).toContain(FIRST_TEXT)
    expect(told).toContain(SECOND_TEXT)
  })

  it('reports no change, not a failure, when the complete field has none', async () => {
    page = await open(
      rewriteScript(
        { content: UNCHANGED_THEN_HALF, cutOff: true },
        'Nothing changed.',
      ),
    )
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await waitForAgentReply(page, 'Nothing changed.')

    // The title was written in full: the rewrite didn't fail. The model is
    // told which fields were not.
    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain('no changes to the fields it completed')
    expect(told).toContain('2 field(s) have no new text and are unchanged')
    expect(told).toContain(FIRST_TEXT)
    expect(told).toContain(SECOND_TEXT)
    expect(
      await page
        .locator('[data-test="agent-tool"]')
        .getAttribute('data-test-status'),
    ).toBe('success')
    expect(writes()).toBe(0)
  })

  it('fails when the request fails before a field is complete', async () => {
    page = await open(
      rewriteScript({ content: '', error: 'Overloaded' }, 'Nothing came.'),
    )
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await waitForAgentReply(page, 'Nothing came.')

    expect(results).toHaveLength(1)
    const { error } = results[0]!
    expect(error).toContain('The rewrite produced no complete text.')
    expect(error).toContain(
      'request failed before its response was complete (Overloaded)',
    )
    expect(error).toContain('3 field(s) have no new text and are unchanged')
    expect(writes()).toBe(0)
  })
})
