import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  expectAgentTokenUsage,
  getAgentTranscript,
  submitAgentPrompt,
  transcriptNotes,
  transcriptText,
  waitForAgentReply,
} from '../../support/agent'
import { nextMutation } from '../../support/mutations'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { openSidebar } from '../../support/sidebar'
import { editorPath, openEditor } from '../../support/session'

const PATH = editorPath('/en/empty', 'empty')
const SUMMARY = 'The user sent two messages, and got two replies.'

const reply = (text: string, inputTokens?: number): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text }],
  ...(inputTokens ? { usage: { inputTokens, outputTokens: 5 } } : {}),
})

/**
 * The second request takes more than the ceiling: before the third message
 * joins the conversation, the server asks for a summary.
 */
const script: MockScript = [
  { type: 'ceiling', tokens: 1000 },
  {
    type: 'summary',
    content: SUMMARY,
    usage: { inputTokens: 1300, outputTokens: 40 },
  },
  reply('Reply one.', 300),
  reply('Reply two.', 1100),
  reply('Reply three.'),
  reply('Reply four.'),
]

const USER = '[data-test="agent-user-message"]'
const SUMMARISED = '[data-test-server-tool="conversation_summarised"]'

/** The user's messages and the line of the summary, in their order. */
function order(page: Page): Promise<string[]> {
  return page
    .locator(`${USER}, ${SUMMARISED}`)
    .evaluateAll((elements) =>
      elements.map((el) =>
        el.hasAttribute('data-test-server-tool') ? 'summary' : 'message',
      ),
    )
}

/** How many of the user's messages offer a retry, by their place. */
async function retryable(page: Page): Promise<boolean[]> {
  const messages = page.locator(USER)
  const offered: boolean[] = []
  for (let i = 0; i < (await messages.count()); i++) {
    offered.push(
      (await messages
        .nth(i)
        .locator('[data-test="agent-message-retry"]')
        .count()) > 0,
    )
  }
  return offered
}

/**
 * A conversation only grows: nothing of it is shortened along the way. When
 * a request took more of the model's context than the ceiling, the server
 * asks the model once for a summary, and the conversation starts again from
 * that. The user keeps reading the earlier messages, but can't retry or
 * edit them: the server has none of them.
 */
describe('agent: a conversation over its context ceiling', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  const pages: Page[] = []

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: script,
    })
    pages.push(page)
    await openSidebar(page, 'agent')
  })

  afterAll(async () => {
    await Promise.all(pages.map((p) => p.close()))
  })

  // The tests after this one read the conversation it writes.
  it('starts again from a summary before the next message', async () => {
    await submitAgentPrompt(page, 'first message')
    await waitForAgentReply(page, 'Reply one.')
    await submitAgentPrompt(page, 'second message')
    await waitForAgentReply(page, 'Reply two.')

    const saved = nextMutation(page, 'pbAgentConversationUpsert', (variables) =>
      variables.dataUser.includes('Reply three.'),
    )
    await submitAgentPrompt(page, 'third message')
    await waitForAgentReply(page, 'Reply three.')
    await saved

    const transcript = await getAgentTranscript(page)

    // The request for the summary sends the conversation as it was; the
    // one after it has none of the earlier messages.
    expect(
      transcript.requests.map((r) => [r.purpose ?? 'turn', r.verdict]),
    ).toEqual([
      ['turn', { unchanged: true, baseline: 'new', changes: [] }],
      ['turn', { unchanged: true, changes: [] }],
      ['summary', { unchanged: true, changes: [] }],
      ['turn', { unchanged: true, baseline: 'cut', changes: [] }],
    ])

    // The conversation is the summary with the editor's state, then the
    // message that was sent.
    const [first, ...rest] = transcript.messages
    expect(first!.harness).toBe(true)
    expect(transcriptText(first!)).toContain(SUMMARY)
    expect(transcriptNotes(first!)[0]).toMatch(/^Editor state: /)
    expect(rest.map((row) => `${row.type}: ${transcriptText(row)}`)).toEqual([
      'user: third message',
      'agent: Reply three.',
    ])
  })

  it('marks where the summary is, and offers no retry before it', async () => {
    expect(await order(page)).toEqual([
      'message',
      'message',
      'summary',
      'message',
    ])
    await expect.poll(() => retryable(page)).toEqual([false, false, true])
    // No word of the summary is shown.
    expect(
      await page.locator('[data-test="agent-assistant-message"]').count(),
    ).toBe(3)
  })

  it("counts the summary's tokens", async () => {
    await expectAgentTokenUsage(page, {
      inputTokens: 300 + 1100 + 1300,
      outputTokens: 5 + 5 + 40,
    })
  })

  it('is restored as it was summarised, and goes on from there', async () => {
    const reader = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: [{ type: 'restore' }, ...script],
    })
    pages.push(reader)
    await openSidebar(reader, 'agent')
    await waitForAgentReply(reader, 'Reply three.')

    expect(await order(reader)).toEqual([
      'message',
      'message',
      'summary',
      'message',
    ])
    await expect.poll(() => retryable(reader)).toEqual([false, false, true])

    // The model's fourth response: the three before the restore count,
    // two of them from before the summary.
    await submitAgentPrompt(reader, 'fourth message')
    await waitForAgentReply(reader, 'Reply four.')

    const transcript = await getAgentTranscript(reader)
    expect(
      transcript.requests.map((r) => [r.purpose ?? 'turn', r.verdict.baseline]),
    ).toEqual([['turn', 'restored']])
    expect(transcriptText(transcript.messages[0]!)).toContain(SUMMARY)
  })
})
