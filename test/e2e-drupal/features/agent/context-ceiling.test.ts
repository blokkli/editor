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
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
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

/** What each of the user's messages offers to do with it, by their place. */
async function offers(page: Page): Promise<string[]> {
  const messages = page.locator(USER)
  const offered: string[] = []
  for (let i = 0; i < (await messages.count()); i++) {
    const has = async (action: string) =>
      (await messages
        .nth(i)
        .locator(`[data-test="agent-message-${action}"]`)
        .count()) > 0
    offered.push(
      [(await has('retry')) ? 'retry' : '', (await has('edit')) ? 'edit' : '']
        .filter(Boolean)
        .join(', '),
    )
  }
  return offered
}

/** A response that adds a title to the page. */
const addTitle = (
  id: string,
  title: string,
  inputTokens: number,
): MockScript[number] => ({
  type: 'agent',
  content: [
    {
      type: 'tool_use',
      id,
      name: 'add_paragraphs',
      input: {
        parent: {
          type: 'node',
          uuid: seedUuid('node', 'empty'),
          field: 'field_paragraphs',
        },
        position: 'end',
        paragraphs: [
          { bundle: 'title', contentFields: { field_title: title } },
        ],
      },
    },
  ],
  usage: { inputTokens, outputTokens: 5 },
})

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

  it('marks where the summary is, and offers no retry or edit before it', async () => {
    expect(await order(page)).toEqual([
      'message',
      'message',
      'summary',
      'message',
    ])
    await expect.poll(() => offers(page)).toEqual(['', '', 'retry, edit'])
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
    await expect.poll(() => offers(reader)).toEqual(['', '', 'retry, edit'])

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

  // The summary can also come while the agent works: after a round of tool
  // calls whose request went over the ceiling. The message it works on is
  // then behind the summary as well. Last: it changes the page.
  it('marks the message that the agent was working on, too', async () => {
    const working = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: [
        { type: 'ceiling', tokens: 1000 },
        {
          type: 'summary',
          content: SUMMARY,
          usage: { inputTokens: 1300, outputTokens: 40 },
        },
        addTitle('tu_one', 'One', 300),
        addTitle('tu_two', 'Two', 1100),
        reply('Both added.'),
        reply('Reply after.'),
      ],
    })
    pages.push(working)
    await openSidebar(working, 'agent')

    await submitAgentPrompt(working, 'Add two titles.')
    await waitForAgentReply(working, 'Both added.')

    const transcript = await getAgentTranscript(working)
    expect(transcript.requests.map((r) => r.purpose ?? 'turn')).toEqual([
      'turn',
      'turn',
      'summary',
      'turn',
    ])

    expect(await order(working)).toEqual(['message', 'summary'])
    await expect.poll(() => offers(working)).toEqual([''])

    // A message after the summary is one the server has.
    await submitAgentPrompt(working, 'second message')
    await waitForAgentReply(working, 'Reply after.')
    expect(await order(working)).toEqual(['message', 'summary', 'message'])
    await expect.poll(() => offers(working)).toEqual(['', 'retry, edit'])
  })
})
