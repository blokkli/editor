import { setup } from '@nuxt/test-utils/e2e'
import { afterEach, describe, expect, it } from 'vitest'
import type { Page } from 'playwright-core'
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
import { applyDiff } from '../../support/diff'
import { nextMutation } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor } from '../../support/session'

// The two texts of the page "Blocks" (content/nodes/blocks.yml).
const FIRST_TEXT = seedUuid('paragraph', 'first-text')
const SECOND_TEXT = seedUuid('paragraph', 'second-text')

// Two texts that the English analyzer finds hard to read (Flesch Reading
// Ease far below 50), and one it finds easy. Each has the 15 words it needs
// for a score.
const HARD_A =
  '<p>The municipal administration subsequently determined that the comprehensive implementation of the aforementioned infrastructural modernisation necessitates considerable supplementary appropriations, notwithstanding previously communicated budgetary limitations and organisational considerations.</p>'
const HARD_B =
  '<p>Notwithstanding the unprecedented administrative complications, the interdepartmental coordination committee unanimously recommended postponing the comprehensive reorganisation of the municipal documentation procedures until additional independent evaluations become available.</p>'
const EASY =
  '<p>The town hall is open every day. You can come in and ask us for help. We are glad to see you. Please bring your card with you when you come.</p>'

// The first request's response: both texts, both hard to read.
const FIRST_PASS = `[[[FIELD:0]]]\n[[[FULL]]]\n${HARD_A}\n[[[FIELD:1]]]\n[[[FULL]]]\n${HARD_B}`

// A retry's response that improves the second text and begins the first.
const SECOND_THEN_HALF = `[[[FIELD:1]]]\n[[[FULL]]]\n${EASY}\n[[[FIELD:0]]]\n[[[FULL]]]\n<p>Half a te`

/**
 * A conversation that asks to fix the readability of the two texts. The
 * first request gets `FIRST_PASS`, the retry for both texts `retry`.
 */
function retryScript(retry: Omit<MockStreamEntry, 'type'>): MockScript {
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
            request: { template: 'fix_readability' },
            fields: [
              { uuid: FIRST_TEXT, fieldName: 'field_text' },
              { uuid: SECOND_TEXT, fieldName: 'field_text' },
            ],
          },
        },
      ],
    },
    { type: 'stream', content: FIRST_PASS },
    { type: 'stream', ...retry },
    { type: 'agent', content: [{ type: 'text', text: 'Both are done.' }] },
  ]
}

/**
 * A rewrite for readability checks what it got, and asks again for the fields
 * that are still hard to read. A field that such a retry has no new text for
 * keeps the text of the attempt before: the retry's response left it out (it
 * needs no change), was cut off, or its request failed. That text is complete,
 * so the approval offers it, and no retry asks for the field again.
 *
 * Page lifecycle: a page per test, for its script, and a fresh sandbox: each
 * test stores both texts.
 */
describe('agent: a readability retry without a new text for a field', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page | undefined
  /** The results the editor sent for the model. */
  let results: Extract<ClientMessage, { type: 'tool_result' }>[]
  /** The rewrite's requests. */
  let streams: number

  afterEach(async () => {
    await page?.close()
  })

  async function open(script: MockScript): Promise<Page> {
    resetSandbox(sandbox)
    const opened = await openEditor(
      sandbox,
      'Anna Keller',
      BLOCKS_EDITOR_PATH,
      { mockScript: script },
    )
    results = []
    streams = 0
    opened.on('request', (request) => {
      if (request.url().includes('/api/blokkli/agent/stream')) streams++
    })
    await interceptAgentSocket(opened, {
      fromEditor(message) {
        if (message.type === 'tool_result') results.push(message)
      },
    })
    await openAgentPanel(opened)
    return opened
  }

  it.each([
    ['leaves it out', { content: `[[[FIELD:1]]]\n[[[FULL]]]\n${EASY}` }],
    ['is cut off', { content: SECOND_THEN_HALF, cutOff: true as const }],
    ['fails', { content: SECOND_THEN_HALF, error: 'Overloaded' }],
  ])('offers the attempt before when the retry %s', async (_when, retry) => {
    page = await open(retryScript(retry))

    await submitAgentPrompt(page, 'Make the two texts easier to read.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    // Both texts have a complete new text: nothing says "not rewritten".
    expect(
      await page.locator('[data-test="agent-rewrite-cut-off"]').count(),
    ).toBe(0)
    expect(
      await page.locator('[data-test="agent-rewrite-failed"]').count(),
    ).toBe(0)

    // The first text is offered as the first request wrote it, the second
    // as the retry improved it.
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await stored).items).toEqual([
      { uuid: FIRST_TEXT, name: 'field_text', value: HARD_A },
      { uuid: SECOND_TEXT, name: 'field_text', value: EASY },
    ])

    await waitForAgentReply(page, 'Both are done.')
    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    expect(JSON.stringify(results[0]!.result)).not.toContain('no new text')

    // The first request and one retry: the first text, still hard to read,
    // isn't asked for again.
    expect(streams).toBe(2)
  })
})
