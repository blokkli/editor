import { setup } from '@nuxt/test-utils/e2e'
import type { Page, WebSocketRoute } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  answerAgentQuestion,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { nextMutation } from '../../support/mutations'
import { messageTexts } from '../../support/overlays'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import {
  BLOCKS_EDITOR_PATH,
  editorPath,
  openEditor,
} from '../../support/session'

const EMPTY = editorPath('/en/empty', 'empty')
const LIBRARY = editorPath('/en/library', 'translated')

const text = (value: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text: value }],
})

const question: MockScript[number] = {
  type: 'agent',
  content: [
    { type: 'text', text: 'Which one?' },
    {
      type: 'tool_use',
      id: 'tu_ask',
      name: 'ask_question',
      input: {
        question: 'Which one?',
        options: [
          { value: 'a', label: 'The first' },
          { value: 'b', label: 'The second' },
        ],
        multiSelect: false,
      },
    },
  ],
}

/** What the panel shows of its conversation. */
const panel = (page: Page) =>
  page.evaluate(() => {
    const all = (name: string) => [
      ...document.querySelectorAll(`[data-test="${name}"]`),
    ]
    return {
      // A bubble's text has its buttons' labels before the message.
      user: all('agent-user-message').map((el) =>
        (el.textContent ?? '').trim(),
      ),
      assistant: all('agent-assistant-message').map((el) =>
        (el.textContent ?? '').trim(),
      ),
      questions: all('agent-ask-question').length,
      lost: document.querySelectorAll(
        '[data-test-server-tool="connection_lost"]',
      ).length,
      welcome: all('agent-welcome').length,
    }
  })

/** What {@link panel} has for these messages of the user. */
const messages = (...texts: string[]) =>
  texts.map((value) => expect.stringMatching(new RegExp(`${value}$`)))

const draft = (page: Page) =>
  page.locator('[data-test="agent-input"] textarea').inputValue()

/**
 * A connection that closes: a network that fails, a laptop that sleeps, a
 * server that restarts. The server's session ends with it, so the editor
 * asks for the conversation that the panel shows when it's connected again.
 */
describe('agent: a connection that closes', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })
  const pages: Page[] = []

  beforeAll(() => {
    resetSandbox(sandbox)
  })
  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()))
  })

  /** A page with the agent's panel open, and a way to close its connection. */
  async function open(path: string, mockScript: MockScript) {
    const page = await openEditor(sandbox, 'Anna Keller', path, { mockScript })
    pages.push(page)

    const connections: { page: WebSocketRoute; server: WebSocketRoute }[] = []
    // How many of the next attempts to connect fail.
    let failing = 0
    await page.routeWebSocket(/\/api\/blokkli\/agent$/, (socket) => {
      if (failing > 0) {
        failing--
        socket.close()
        return
      }
      connections.push({ page: socket, server: socket.connectToServer() })
    })
    await openAgentPanel(page)

    const more = page.locator('[data-test="agent-more"]')
    return {
      page,
      /**
       * Closes the connection, and resolves when the editor is connected
       * again and ready: after `attempts` attempts that fail.
       */
      async reconnect(attempts = 0) {
        failing = attempts
        const { page: client, server } = connections.at(-1)!
        await server.close()
        await client.close()
        await expect.poll(() => more.isDisabled()).toBe(true)
        await expect
          .poll(() => more.isDisabled(), { timeout: 12_000 })
          .toBe(false)
      },
    }
  }

  /** The turn that ends with this reply is stored. */
  const stored = (page: Page, prompt: string, reply: string) =>
    nextMutation(
      page,
      'pbAgentConversationUpsert',
      (variables) =>
        variables.dataUser.includes(prompt) &&
        variables.dataUser.includes(reply),
    )

  it('brings back the conversation that the panel shows, not the latest', async () => {
    const { page, reconnect } = await open(LIBRARY, [
      text('One.'),
      text('Two.'),
    ])
    const first = stored(page, 'Alpha', 'One.')
    await submitAgentPrompt(page, 'Alpha')
    const alpha = (await first).uuid

    await page.locator('[data-test="agent-new-conversation"]').click()
    const second = stored(page, 'Beta', 'One.')
    await submitAgentPrompt(page, 'Beta')
    await second

    // The earlier one is opened again.
    await page.locator('[data-test="agent-more"]').click()
    await page.locator('[data-test="agent-show-conversations"]').click()
    await page
      .locator(`[data-test="agent-conversation"][data-test-uuid="${alpha}"]`)
      .click()
    await expect
      .poll(async () => (await panel(page)).user)
      .toEqual(messages('Alpha'))

    await reconnect()
    expect(await panel(page)).toMatchObject({
      user: messages('Alpha'),
      assistant: ['One.'],
      lost: 0,
    })

    // The server has it too: its second reply follows.
    await submitAgentPrompt(page, 'Again')
    await waitForAgentReply(page, 'Two.')
  })

  describe('while the agent works on a stored conversation', () => {
    for (const attempts of [0, 1]) {
      const name = attempts
        ? 'does so when the first attempt to connect again fails'
        : 'goes back to what is stored, says so, and gives the message back'
      it(name, async () => {
        const { page, reconnect } = await open(BLOCKS_EDITOR_PATH, [
          text('One.'),
          question,
          text('After.'),
        ])
        const first = stored(page, 'First', 'One.')
        await submitAgentPrompt(page, 'First')
        await first

        await submitAgentPrompt(page, 'Second, with a question')
        await page.locator('[data-test="agent-ask-question"]').waitFor()

        await reconnect(attempts)
        expect(await panel(page)).toEqual({
          user: messages('First'),
          assistant: ['One.'],
          questions: 0,
          lost: 1,
          welcome: 0,
        })
        expect(await draft(page)).toBe('Second, with a question')

        // Sent again, it's the stored conversation's second message.
        await page.locator('[data-test="agent-submit"]').click()
        await answerAgentQuestion(page, 'a')
        await waitForAgentReply(page, 'After.')
      })
    }
  })

  describe("in a new conversation's first turn", () => {
    for (const earlier of [false, true]) {
      const name = earlier
        ? 'starts over when an earlier conversation is stored'
        : 'starts over, says so, and gives the message back'
      it(name, async () => {
        const { page, reconnect } = await open(earlier ? LIBRARY : EMPTY, [
          question,
          text('After.'),
        ])
        if (earlier) {
          const first = stored(page, 'Earlier', 'After.')
          await submitAgentPrompt(page, 'Earlier')
          await answerAgentQuestion(page, 'a')
          await first
          await page.locator('[data-test="agent-new-conversation"]').click()
        }

        await submitAgentPrompt(page, 'Never stored')
        await page.locator('[data-test="agent-ask-question"]').waitFor()

        await reconnect()
        expect(await panel(page)).toEqual({
          user: [],
          assistant: [],
          questions: 0,
          lost: 0,
          welcome: 1,
        })
        expect(await messageTexts(page)).toHaveLength(1)
        expect(await draft(page)).toBe('Never stored')
      })
    }
  })

  it('leaves an empty panel empty', async () => {
    const { page, reconnect } = await open(EMPTY, [
      // The page's latest conversation is restored when the panel opens.
      { type: 'restore' },
      text('One.'),
    ])
    const first = stored(page, 'First', 'One.')
    await submitAgentPrompt(page, 'First')
    await first
    await page.locator('[data-test="agent-new-conversation"]').click()
    await page.locator('[data-test="agent-welcome"]').waitFor()

    await reconnect()
    expect(await panel(page)).toEqual({
      user: [],
      assistant: [],
      questions: 0,
      lost: 0,
      welcome: 1,
    })
  })
})
