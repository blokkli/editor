import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { ClientMessage, MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { applyDiff } from '../../support/diff'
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

/**
 * A conversation that asks for a rewrite of the three fields, whose stream
 * (`content`) ends at the output limit, and then replies.
 */
function rewriteScript(content: string, reply: string): MockScript {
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
    { type: 'stream', content, cutOff: true },
    { type: 'agent', content: [{ type: 'text', text: reply }] },
  ]
}

/**
 * The rewrite's texts come from a request of its own. A response that reaches
 * its output limit ends in the middle of a field: that field has half a text,
 * and the fields after it none. Neither may be taken for rewritten: not by
 * the user, who would approve half a text, nor by the model, which would
 * report a rewrite that didn't happen.
 *
 * Page lifecycle: a page per test, for its script. Only the first test
 * stores a value (the title).
 */
describe('agent: a rewrite whose response is cut off', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page | undefined
  /** The results the editor sent for the model. */
  let results: Extract<ClientMessage, { type: 'tool_result' }>[]

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  afterEach(async () => {
    await page?.close()
  })

  async function open(script: MockScript): Promise<Page> {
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

  it('offers the complete fields only, and says which are missing', async () => {
    // The title is complete, the first text isn't, the second never came.
    page = await open(
      rewriteScript(
        '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten title\n[[[FIELD:1]]]\n[[[FULL]]]\n<p>Half a te',
        'Two fields are left.',
      ),
    )
    const firstText = page.locator(`[data-bk-uuid="${FIRST_TEXT}"]`).first()
    const before = await firstText.textContent()

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    // The approval says how many fields it doesn't offer.
    const notice = page.locator('[data-test="agent-rewrite-cut-off"]')
    await notice.waitFor({ state: 'visible' })
    expect(await notice.getAttribute('data-test-count')).toBe('2')
    // The page shows the first text as it was, not half a new one.
    expect(await firstText.textContent()).toBe(before)

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    // Only the title is written. (Its value ends with a line break, as that
    // of every field that another one follows in a stream: a fault of its
    // own, in the tracker.)
    const { items } = await stored
    expect(items.map((item) => [item?.uuid, item?.name])).toEqual([
      [TITLE, 'field_title'],
    ])
    expect(items[0]?.value.trim()).toBe('Rewritten title')

    // The model is told, and gets to answer.
    await waitForAgentReply(page, 'Two fields are left.')
    expect(results).toHaveLength(1)
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain('reached its output limit')
    expect(told).toContain(`2 field(s) have no new text and are unchanged`)
    expect(told).toContain(FIRST_TEXT)
    expect(told).toContain(SECOND_TEXT)
  })

  it('fails when no field is complete', async () => {
    page = await open(
      rewriteScript('[[[FIELD:0]]]\n[[[FULL]]]\nHalf a ti', 'Nothing came.'),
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
})
