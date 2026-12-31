import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ClientMessage, MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { applyDiff, diffPanel, rejectDiffSegment } from '../../support/diff'
import { storedFieldValue } from '../../support/editable'
import { countMutations } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor, withApp } from '../../support/session'

// "<p>First text.</p>" on the page "Blocks" (content/nodes/blocks.yml).
const TEXT = seedUuid('paragraph', 'first-text')
const REASON = 'As a list, please.'

// A rewrite that changes the text's paragraph and adds a second one: two
// changes for the user to decide.
const script: MockScript = [
  { type: 'routing', tools: ['delegate_text_rewrite'] },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_rewrite',
        name: 'delegate_text_rewrite',
        input: {
          request: { template: 'rewrite', instruction: 'Rewrite it.' },
          fields: [{ uuid: TEXT, fieldName: 'field_text' }],
        },
      },
    ],
  },
  {
    type: 'stream',
    content:
      '[[[FIELD:0]]]\n[[[FULL]]]\n<p>The first text, written anew.</p><p>And a second paragraph.</p>',
  },
  { type: 'agent', content: [{ type: 'text', text: 'As a list, then.' }] },
]

/**
 * The approval has the user decide each changed paragraph of a text, and asks
 * for a reason at each. A user who rejects all of them has rejected the text:
 * the model is told so once, with the reason, and not paragraph by paragraph
 * with each one's markup before and after.
 */
describe('agent: a rewrite whose every change is rejected', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  /** The results the editor sent for the model. */
  const results: Extract<ClientMessage, { type: 'tool_result' }>[] = []

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
      mockScript: script,
    })
    await interceptAgentSocket(page, {
      fromEditor(message) {
        if (message.type === 'tool_result') results.push(message)
      },
    })
    await openAgentPanel(page)
  })

  afterAll(async () => {
    await page.close()
  })

  it('tells the model once that the text was rejected, and why', async () => {
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')
    const steps = () => withApp(page, (app) => app.state.mutations.value.length)
    const stepsBefore = await steps()

    await submitAgentPrompt(page, 'Rewrite the first text.')
    await diffPanel(page).waitFor()
    await expect
      .poll(() =>
        page.locator('[data-test="diff-approval-highlight-item"]').count(),
      )
      .toBe(2)

    // Both rejected: the text has one field for the reason of both.
    await rejectDiffSegment(page, '0')
    await rejectDiffSegment(page, '1')
    const reason = page.locator('[data-test="diff-approval-shared-reason"]')
    await reason.waitFor()
    expect(
      await page.locator('[data-test="diff-approval-reason"]').count(),
    ).toBe(0)
    await reason.fill(REASON)
    await applyDiff(page)
    await waitForAgentReply(page, 'As a list, then.')

    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    expect(results[0]!.result).toMatchObject({
      acceptedCount: 0,
      rejectedByUser: {
        [TEXT]: { field_text: { reasonForRejection: REASON } },
      },
      agentMessage: expect.stringContaining(
        `Rejected fields:\n- ${TEXT} "field_text" (reason: ${REASON})`,
      ),
    })
    // No paragraph of it is named, and none of its markup comes back.
    const told = JSON.stringify(results[0]!.result)
    expect(told).not.toContain('rejectedSegments')
    expect(told).not.toContain('written anew')

    // Nothing was accepted, so nothing is written: not an update without a
    // value either, which would be a step of the page's history.
    expect(await steps()).toBe(stepsBefore)
    expect(writes()).toBe(0)
    expect(await storedFieldValue(page, TEXT, 'field_text')).toBe(
      '<p>First text.</p>',
    )
  })
})
