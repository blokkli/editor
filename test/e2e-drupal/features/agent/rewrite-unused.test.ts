import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, describe, expect, it } from 'vitest'
import type { ClientMessage, MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { applyDiff, diffPanel } from '../../support/diff'
import { countMutations, nextMutation } from '../../support/mutations'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor } from '../../support/session'

// The first three paragraphs of the page "Blocks" (content/nodes/blocks.yml):
// "First title", "<p>First text.</p>" and "<p>Second text.</p>".
const TITLE = seedUuid('paragraph', 'first-title')
const FIRST_TEXT = seedUuid('paragraph', 'first-text')
const SECOND_TEXT = seedUuid('paragraph', 'second-text')

/**
 * A conversation that asks for a rewrite of the three fields, gets `stream`
 * as the complete response to it, and then replies.
 */
function rewriteScript(stream: string, reply: string): MockScript {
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
    { type: 'stream', content: stream },
    { type: 'agent', content: [{ type: 'text', text: reply }] },
  ]
}

/**
 * A complete response leaves out the fields that need no change. So a field
 * without a new text means "no change" to the editor, and to the model that
 * asked for the rewrite. That holds for a response that is made of edits. One
 * that has something else (no marker, a field that wasn't asked for, a search
 * that isn't in the text) meant a change that the field doesn't get: the
 * model has to be told, or it reports a rewrite that changed nothing as done,
 * or takes a text for fine that was never rewritten.
 *
 * Page lifecycle: a page per test, for its script, and a fresh sandbox: a
 * title that one test stored would be no change in the next.
 */
describe("agent: a rewrite whose response can't be used", async () => {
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

  /** The row of the rewrite's call in the panel: `success` or `error`. */
  const toolStatus = (page: Page) =>
    page.locator('[data-test="agent-tool"]').getAttribute('data-test-status')

  it.each([
    ['leaves every field out', ''],
    // What the small model does with a text that it finds nothing to change
    // in: it writes it again.
    ['writes a text as it is', '[[[FIELD:0]]]\n[[[FULL]]]\nFirst title'],
  ])('reports no change when the response %s', async (_what, stream) => {
    page = await open(rewriteScript(stream, 'Nothing to change.'))
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await waitForAgentReply(page, 'Nothing to change.')

    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain('produced no changes to any fields')
    expect(told).not.toContain('got no edit')
    expect(told).not.toContain('found nothing to replace')
    expect(await toolStatus(page)).toBe('success')
    expect(writes()).toBe(0)
  })

  it.each([
    ['has no edit at all', 'The three texts are fine as they are.'],
    ['writes a text without the markers', '<p>A new text.</p>'],
    ["writes a field's text without its mode", '[[[FIELD:1]]]\n<p>New.</p>'],
  ])('fails when the response %s', async (_what, stream) => {
    page = await open(rewriteScript(stream, 'Nothing came of it.'))
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await waitForAgentReply(page, 'Nothing came of it.')

    // The call failed, and its error names the fields that got nothing.
    expect(results).toHaveLength(1)
    const { error } = results[0]!
    expect(error).toContain(
      'The rewrite produced no edit that could be applied.',
    )
    expect(error).toContain('was not an edit of a field of the request')
    expect(error).toContain('3 field(s) of the request got no edit')
    for (const uuid of [TITLE, FIRST_TEXT, SECOND_TEXT]) {
      expect(error).toContain(uuid)
    }
    expect(await toolStatus(page)).toBe('error')
    expect(writes()).toBe(0)
  })

  it('offers the fields that were written, and says which got no edit', async () => {
    // The title, and a text for a fourth field: the request has three.
    page = await open(
      rewriteScript(
        '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten title\n[[[FIELD:3]]]\n[[[FULL]]]\n<p>A text for no field.</p>',
        'Two got nothing.',
      ),
    )
    const firstText = page.locator(`[data-bk-uuid="${FIRST_TEXT}"]`).first()
    const before = await firstText.textContent()

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    // The approval says how many fields it doesn't offer, in its panel: the
    // conversation is behind it.
    const notice = diffPanel(page).locator('[data-test="agent-rewrite-unused"]')
    await notice.waitFor({ state: 'visible' })
    expect(await notice.getAttribute('data-test-count')).toBe('2')
    expect(await firstText.textContent()).toBe(before)

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await stored).items).toEqual([
      { uuid: TITLE, name: 'field_title', value: 'Rewritten title' },
    ])

    await waitForAgentReply(page, 'Two got nothing.')
    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain('was not an edit of a field of the request')
    expect(told).toContain('2 field(s) of the request got no edit')
    expect(told).toContain(FIRST_TEXT)
    expect(told).toContain(SECOND_TEXT)
    expect(told).not.toContain(`\\"${TITLE}\\" field_title`)
  })

  // The result names the fields that changed. The model is told how many
  // others the writer left as they are, or it reads the page again to see
  // what became of them.
  it('says how many fields the writer left as they are, beside those it changed', async () => {
    // A new title; the first text is left out, the second written as it is.
    page = await open(
      rewriteScript(
        '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten title\n[[[FIELD:2]]]\n[[[FULL]]]\n<p>Second text.</p>',
        'One changed.',
      ),
    )

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await stored).items).toEqual([
      { uuid: TITLE, name: 'field_title', value: 'Rewritten title' },
    ])

    await waitForAgentReply(page, 'One changed.')
    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain(TITLE)
    expect(told).toContain(
      '2 other field(s) of the request are as they were: the writer changed nothing in them.',
    )
  })

  it("fails when none of a field's edits finds its text", async () => {
    // The other two fields are left out: they need no change.
    page = await open(
      rewriteScript(
        '[[[FIELD:1]]]\n[[[SEARCH]]]\nWords that are not there\n[[[REPLACE]]]\nOther words',
        'It found nothing.',
      ),
    )
    const firstText = page.locator(`[data-bk-uuid="${FIRST_TEXT}"]`).first()
    const before = await firstText.textContent()
    const writes = countMutations(page, 'pbBulkUpdateFieldValues')

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await waitForAgentReply(page, 'It found nothing.')

    expect(results).toHaveLength(1)
    const { error } = results[0]!
    expect(error).toContain(
      'The rewrite produced no edit that could be applied.',
    )
    expect(error).toContain(
      "edits of 1 field(s) found nothing to replace: what they search for is not in the field's text",
    )
    expect(error).toContain(`"${FIRST_TEXT}" field_text`)
    // Not the fields that the response left out.
    expect(error).not.toContain(TITLE)
    expect(error).not.toContain(SECOND_TEXT)
    expect(await toolStatus(page)).toBe('error')
    expect(await firstText.textContent()).toBe(before)
    expect(writes()).toBe(0)
  })

  it('offers a text with the edits that found theirs, and says how many did not', async () => {
    page = await open(
      rewriteScript(
        '[[[FIELD:1]]]\n[[[SEARCH]]]\nFirst text\n[[[REPLACE]]]\nA rewritten text\n[[[SEARCH]]]\nWords that are not there\n[[[REPLACE]]]\nOther words',
        'One edit is missing.',
      ),
    )

    await submitAgentPrompt(page, 'Rewrite the three fields.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })
    // Every field that was meant to change is offered.
    expect(
      await page.locator('[data-test="agent-rewrite-unused"]').count(),
    ).toBe(0)

    const stored = nextMutation(page, 'pbBulkUpdateFieldValues')
    await applyDiff(page)
    expect((await stored).items).toEqual([
      {
        uuid: FIRST_TEXT,
        name: 'field_text',
        value: '<p>A rewritten text.</p>',
      },
    ])

    await waitForAgentReply(page, 'One edit is missing.')
    expect(results).toHaveLength(1)
    expect(results[0]!.error).toBeUndefined()
    const told = JSON.stringify(results[0]!.result)
    expect(told).toContain('found nothing to replace and are not part of the')
    expect(told).toContain(`\\"${FIRST_TEXT}\\" field_text (1 of 2 edits)`)
  })
})
