import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript, Transcript } from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  submitAgentPrompt,
  transcriptNotes,
  transcriptText,
  waitForAgentReply,
  withoutNoteRows,
} from '../../support/agent'
import { nextMutation } from '../../support/mutations'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { openSidebar } from '../../support/sidebar'
import { editorPath, openEditor } from '../../support/session'

const PATH = editorPath('/en/empty', 'empty')

const script: MockScript = [
  { type: 'agent', content: [{ type: 'text', text: 'Reply one.' }] },
  { type: 'agent', content: [{ type: 'text', text: 'Reply two.' }] },
  { type: 'agent', content: [{ type: 'text', text: 'Reply three.' }] },
]

/** The conversation as the model gets it: who said what. */
/** What the user and the model said, without the editor's notes. */
function said(transcript: Transcript): string[] {
  return withoutNoteRows(transcript).map(
    (row) => `${row.type}: ${transcriptText(row)}`,
  )
}

/**
 * A retry or an edit of a message replaces it: the server removes the
 * message it names and what followed it, so the message is in the
 * conversation once. The message is named by the id the server recorded it
 * under, which the client stores with the conversation.
 */
describe('agent: a message that is sent again', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const pages: Page[] = []

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()))
  })

  async function open(mockScript: MockScript): Promise<Page> {
    const page = await openEditor(sandbox, 'Anna Keller', PATH, { mockScript })
    pages.push(page)
    return page
  }

  /** Two messages and their replies. */
  async function converse(page: Page): Promise<void> {
    await submitAgentPrompt(page, 'first message')
    await waitForAgentReply(page, 'Reply one.')
    await submitAgentPrompt(page, 'second message')
    await waitForAgentReply(page, 'Reply two.')
  }

  const userMessage = (page: Page, index: number) =>
    page.locator('[data-test="agent-user-message"]').nth(index)

  it('replaces the message with a retry', async () => {
    const page = await open(script)
    await openSidebar(page, 'agent')
    await converse(page)

    await userMessage(page, 1).hover()
    await userMessage(page, 1)
      .locator('[data-test="agent-message-retry"]')
      .click()
    // The model's second response again: the first exchange stayed.
    await expect
      .poll(() => page.locator('[data-test="agent-user-message"]').count())
      .toBe(2)
    await waitForAgentReply(page, 'Reply two.')

    const transcript = await getAgentTranscript(page)
    expect(said(transcript)).toEqual([
      'user: first message',
      'agent: Reply one.',
      'user: second message',
      'agent: Reply two.',
    ])
    expect(transcript.requests.map((r) => r.verdict.baseline)).toEqual([
      'new',
      undefined,
      'truncated',
    ])
  })

  it('replaces the message with its edit', async () => {
    const page = await open(script)
    await openSidebar(page, 'agent')
    await converse(page)

    // The first message: the whole conversation goes.
    await userMessage(page, 0).hover()
    await userMessage(page, 0)
      .locator('[data-test="agent-message-edit"]')
      .click()
    await page
      .locator('[data-test="agent-message-edit-input"]')
      .fill('another message')
    await page.locator('[data-test="agent-message-edit-save"]').click()
    await waitForAgentReply(page, 'Reply one.')
    await expect
      .poll(() => page.locator('[data-test="agent-user-message"]').count())
      .toBe(1)

    expect(said(await getAgentTranscript(page))).toEqual([
      'user: another message',
      'agent: Reply one.',
    ])
  })

  it('replaces a message of a restored conversation', async () => {
    const writer = await open(script)
    // Saved after the second turn.
    await openSidebar(writer, 'agent')
    await submitAgentPrompt(writer, 'first message')
    await waitForAgentReply(writer, 'Reply one.')
    const saved = nextMutation(
      writer,
      'pbAgentConversationUpsert',
      (variables) => variables.dataUser.includes('Reply two.'),
    )
    await submitAgentPrompt(writer, 'second message')
    await saved

    const reader = await open([{ type: 'restore' }, ...script])
    await openSidebar(reader, 'agent')
    await waitForAgentReply(reader, 'Reply two.')

    await userMessage(reader, 1).hover()
    await userMessage(reader, 1)
      .locator('[data-test="agent-message-retry"]')
      .click()
    await expect
      .poll(async () => said(await getAgentTranscript(reader)))
      .toEqual([
        'user: first message',
        'agent: Reply one.',
        'user: second message',
        'agent: Reply two.',
      ])
    // After a restore, the editor's state comes again, in full, before the
    // message.
    const transcript = await getAgentTranscript(reader)
    const index = transcript.messages.findIndex(
      (row) => transcriptText(row) === 'second message',
    )
    expect(transcriptNotes(transcript.messages[index - 1]!)[0]).toMatch(
      /^Editor state: [^]* The conversation was resumed: /,
    )
  })
})
