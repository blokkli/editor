import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  openAgentPanel,
  shownConversation,
  submitAgentPrompt,
  transcriptNotes,
  transcriptText,
  waitForAgentReply,
  withoutNoteRows,
} from '../../support/agent'
import { blockCount } from '../../support/blocks'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const PATH = editorPath('/en/empty', 'empty')

const script: MockScript = [
  { type: 'agent', content: [{ type: 'text', text: 'Hello.' }] },
  // The second message: declined after the first words of the reply. The
  // declined response isn't one of the conversation's, so every message
  // after it gets this entry too.
  {
    type: 'agent',
    content: [{ type: 'text', text: 'Here is how you' }],
    refused: true,
  },
]

/** What the user and the model said, as the server has it. */
async function said(page: Page): Promise<string[]> {
  return withoutNoteRows(await getAgentTranscript(page)).map(transcriptText)
}

/**
 * The provider's safeguards can decline a request: a successful response
 * that ends early, without an answer or with a part of one. The panel says
 * so in place of the reply, and the declined turn leaves the conversation:
 * with it in the history, the provider declines what follows it too.
 *
 * Page lifecycle: one page. The tests go on from one another.
 */
describe('agent: a request that the provider declines', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    await openAgentPanel(page)
  })

  afterAll(async () => {
    await page.close()
  })

  it('says so in place of the reply', async () => {
    await submitAgentPrompt(page, 'Hello')
    await waitForAgentReply(page, 'Hello.')
    await submitAgentPrompt(page, 'Write about X.')

    // The message stays, and what was shown of the reply is gone.
    await expect
      .poll(() => shownConversation(page))
      .toEqual(['user', 'assistant', 'user', 'refused'])
    expect(
      await page
        .locator('[data-test="agent-assistant-message"]')
        .allInnerTexts(),
    ).toEqual(['Hello.'])
    // The turn is over: the panel takes the next message.
    await page.locator('[data-test="agent-cancel"]').waitFor({
      state: 'detached',
    })
    expect(await page.locator('[data-test="agent-error"]').count()).toBe(0)
  })

  it('has the declined turn no longer in the conversation', async () => {
    expect(await said(page)).toEqual(['Hello', 'Hello.'])
  })

  it('takes the declined message rephrased', async () => {
    // The server has no entry of the message any more: its edit is a new
    // message, not one that replaces it.
    const declined = page.locator('[data-test="agent-user-message"]').nth(1)
    await declined.hover()
    await declined.locator('[data-test="agent-message-edit"]').click()
    await page
      .locator('[data-test="agent-message-edit-input"]')
      .fill('Write about Y.')
    await page.locator('[data-test="agent-message-edit-save"]').click()

    // Declined again, as the script has it: in the panel, the rephrased
    // message took the declined one's place.
    await expect
      .poll(() =>
        page.locator('[data-test="agent-message-text"]').allInnerTexts(),
      )
      .toEqual(['Hello', 'Write about Y.'])
    await expect
      .poll(() => shownConversation(page))
      .toEqual(['user', 'assistant', 'user', 'refused'])
    await page.locator('[data-test="agent-cancel"]').waitFor({
      state: 'detached',
    })
    expect(await page.locator('[data-test="agent-error"]').count()).toBe(0)
    expect(await said(page)).toEqual(['Hello', 'Hello.'])
  })
})

// A response that adds a title, and is declined after that call.
const addedThenDeclined: MockScript = [
  {
    type: 'agent',
    content: [
      { type: 'text', text: 'Adding it.' },
      {
        type: 'tool_use',
        id: 'tu_add',
        name: 'add_paragraphs',
        input: {
          parent: {
            type: 'node',
            uuid: seedUuid('node', 'empty'),
            field: 'field_paragraphs',
          },
          position: 'end',
          paragraphs: [
            { bundle: 'title', contentFields: { field_title: 'Trams' } },
          ],
        },
      },
    ],
    refused: true,
  },
]

/**
 * A tool call runs when its input is complete, while the response still
 * streams: the response's end, which says that it was declined, comes
 * after. What the call changed stays on the page, and the conversation has
 * no record of it.
 *
 * Page lifecycle: a page of its own, for its script.
 */
describe('agent: a declined response whose call ran', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: addedThenDeclined,
    })
    await openAgentPanel(page)
  })

  afterAll(async () => {
    await page.close()
  })

  it('keeps the change, and tells the model of it with the next message', async () => {
    const before = await blockCount(page)
    await submitAgentPrompt(page, 'Add a title.')

    await expect
      .poll(() => shownConversation(page))
      .toEqual(['user', 'refused'])
    await page.locator('[data-test="agent-cancel"]').waitFor({
      state: 'detached',
    })
    // The change is on the page and its row in the panel: the user sees
    // what was done. The text of the response is gone.
    expect(await blockCount(page)).toBe(before + 1)
    const rows = page.locator(
      '[data-test="agent-tool"][data-test-tool="add_paragraphs"]',
    )
    expect(await rows.count()).toBe(1)
    expect(
      await page.locator('[data-test="agent-assistant-message"]').count(),
    ).toBe(0)
    // The server has neither the message nor the call.
    expect(await said(page)).toEqual([])

    // The next message (declined again, as the script has it) comes with
    // what changed since the declined one: the model has no record of it.
    await submitAgentPrompt(page, 'What is on the page?')
    await expect
      .poll(() => shownConversation(page))
      .toEqual(['user', 'refused', 'user', 'refused'])
    const notes = (await getAgentTranscript(page)).messages.flatMap(
      transcriptNotes,
    )
    expect(
      notes.filter((note) =>
        note.startsWith(
          "The page has a change that this conversation doesn't show:",
        ),
      ),
    ).toHaveLength(1)
  })
})
