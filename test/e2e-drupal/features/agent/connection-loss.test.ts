import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  afterOpening,
  answerAgentQuestion,
  breakStoredSignatures,
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  transcriptText,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { selectBlock } from '../../support/blocks'
import { clickItemDropdownAction } from '../../support/itemActions'
import { countMutations, nextMutation } from '../../support/mutations'
import { dismissMessages, messageTexts } from '../../support/overlays'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { topLevelBlockUuids } from '../../support/selection'
import {
  BLOCKS_EDITOR_PATH,
  editorPath,
  openEditor,
} from '../../support/session'

const EMPTY = editorPath('/en/empty', 'empty')
const LIBRARY = editorPath('/en/library', 'translated')
const SAVE = '/api/graphql_middleware/mutation/pbAgentConversationUpsert'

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

const plan: MockScript[number] = {
  type: 'agent',
  content: [
    {
      type: 'tool_use',
      id: 'tu_plan',
      name: 'create_plan',
      input: {
        title: 'Two searches',
        steps: [
          { label: 'First', description: 'Search for the first word.' },
          { label: 'Second', description: 'Search for the second word.' },
        ],
      },
    },
  ],
}

/** What the panel shows: its conversation, and what is in its input. */
const panel = (page: Page) =>
  page.evaluate(() => {
    const all = (selector: string) => [...document.querySelectorAll(selector)]
    const named = (name: string) => all(`[data-test="${name}"]`)
    return {
      // A bubble's text has its buttons' labels before the message.
      user: named('agent-user-message').map((el) =>
        (el.textContent ?? '').trim(),
      ),
      assistant: named('agent-assistant-message').map((el) =>
        (el.textContent ?? '').trim(),
      ),
      questions: named('agent-ask-question').length,
      plans: named('agent-plan').length,
      lost: all('[data-test-server-tool="connection_lost"]').length,
      welcome: named('agent-welcome').length,
      attached: all('[data-test="agent-input"] [data-test="agent-attachment"]')
        .length,
    }
  })

/** A panel without a conversation. */
const NOTHING = {
  user: [],
  assistant: [],
  questions: 0,
  plans: 0,
  lost: 0,
  welcome: 1,
  attached: 0,
}

/** What {@link panel} has for these messages of the user. */
const messages = (...texts: string[]) =>
  texts.map((value) => expect.stringMatching(new RegExp(`${value}$`)))

/**
 * For the tests that are 9 seconds long by themselves, since the editor
 * waits 3 seconds before each attempt to connect again: one has two turns
 * before it, the others two attempts. A first run against a cold dev server
 * took one of them over the 15 seconds that a test gets.
 */
const LONG = 30_000

const input = (page: Page) => page.locator('[data-test="agent-input"] textarea')

const draft = (page: Page) => input(page).inputValue()

/** Pastes a text that is long enough to become an attachment. */
async function attach(page: Page, content: string) {
  await input(page).evaluate((element, content) => {
    const data = new DataTransfer()
    data.setData('text/plain', content)
    element.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, content)
  await page
    .locator('[data-test="agent-input"] [data-test="agent-attachment"]')
    .waitFor()
}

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
  async function open(
    path: string,
    mockScript: MockScript,
    hooks?: Parameters<typeof interceptAgentSocket>[1],
  ) {
    const page = await openEditor(sandbox, 'Anna Keller', path, { mockScript })
    pages.push(page)

    const socket = await interceptAgentSocket(page, hooks)
    await openAgentPanel(page)

    const more = page.locator('[data-test="agent-more"]')
    /** Closes the connection; the first `attempts` to connect again fail. */
    async function drop(attempts = 0) {
      await socket.close(attempts)
      await expect.poll(() => more.isDisabled()).toBe(true)
    }
    /** Resolves when the editor is connected again, and the agent ready. */
    async function ready() {
      await expect
        .poll(() => more.isDisabled(), { timeout: 12_000 })
        .toBe(false)
    }
    return {
      page,
      drop,
      ready,
      /** Whether the agent takes messages. */
      isReady: async () => !(await more.isDisabled()),
      async reconnect(attempts = 0) {
        await drop(attempts)
        await ready()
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

  /** A conversation's first turn, stored: "First", "One.". */
  async function firstTurn(page: Page): Promise<string> {
    const first = stored(page, 'First', 'One.')
    await submitAgentPrompt(page, 'First')
    return (await first).uuid
  }

  const entry = (page: Page, uuid: string) =>
    page.locator(`[data-test="agent-conversation"][data-test-uuid="${uuid}"]`)

  async function openList(page: Page) {
    await page.locator('[data-test="agent-more"]').click()
    await page.locator('[data-test="agent-show-conversations"]').click()
    await page.locator('[data-test="agent-conversation"]').first().waitFor()
  }

  it(
    'brings back the conversation that the panel shows, not the latest',
    { timeout: LONG },
    async () => {
      const { page, reconnect } = await open(LIBRARY, [text('One.')])
      const first = stored(page, 'Alpha', 'One.')
      await submitAgentPrompt(page, 'Alpha')
      const alpha = (await first).uuid

      await page.locator('[data-test="agent-new-conversation"]').click()
      const second = stored(page, 'Beta', 'One.')
      await submitAgentPrompt(page, 'Beta')
      await second

      // The earlier one is opened again.
      await openList(page)
      await entry(page, alpha).click()
      await expect
        .poll(async () => (await panel(page)).user)
        .toEqual(messages('Alpha'))

      await reconnect()
      expect(await panel(page)).toMatchObject({
        user: messages('Alpha'),
        assistant: ['One.'],
        lost: 0,
      })

      // The server has it too.
      const rows = afterOpening(await getAgentTranscript(page))
      expect(rows.map(transcriptText).filter(Boolean)).toEqual([
        'Alpha',
        'One.',
      ])
    },
  )

  describe('while the agent works on a stored conversation', () => {
    it('goes back to what is stored, says so, and gives the message back', async () => {
      const { page, reconnect } = await open(BLOCKS_EDITOR_PATH, [
        text('One.'),
        question,
        text('After.'),
      ])
      await firstTurn(page)

      // The second message has an attachment.
      await attach(page, 'A long note. '.repeat(50))
      await submitAgentPrompt(page, 'Second, with a question')
      await page.locator('[data-test="agent-ask-question"]').waitFor()
      // The input is empty again: the attachment went with the message.
      await expect.poll(async () => (await panel(page)).attached).toBe(0)

      await reconnect()
      expect(await panel(page)).toEqual({
        user: messages('First'),
        assistant: ['One.'],
        questions: 0,
        plans: 0,
        lost: 1,
        welcome: 0,
        attached: 1,
      })
      expect(await draft(page)).toBe('Second, with a question')

      // Sent again, it's the stored conversation's second message.
      await page.locator('[data-test="agent-submit"]').click()
      await answerAgentQuestion(page, 'a')
      await waitForAgentReply(page, 'After.')
    })

    it(
      'takes back the plan of the lost turn, also after an attempt to connect that fails',
      { timeout: LONG },
      async () => {
        const { page, reconnect } = await open(BLOCKS_EDITOR_PATH, [
          text('One.'),
          plan,
        ])
        await firstTurn(page)

        await submitAgentPrompt(page, 'Second, with a plan')
        await page.locator('[data-test="agent-plan-approve"]').waitFor()

        await reconnect(1)
        // The plan leaves with a transition.
        await page.locator('[data-test="agent-plan"]').waitFor({
          state: 'detached',
        })
        expect(await panel(page)).toEqual({
          user: messages('First'),
          assistant: ['One.'],
          questions: 0,
          plans: 0,
          lost: 1,
          welcome: 0,
          attached: 0,
        })
        // The message is kept over the attempt that failed.
        expect(await draft(page)).toBe('Second, with a plan')
      },
    )

    it('keeps what the user wrote meanwhile', async () => {
      const { page, drop, ready } = await open(BLOCKS_EDITOR_PATH, [
        text('One.'),
        question,
      ])
      await firstTurn(page)
      await submitAgentPrompt(page, 'Second, with a question')
      await page.locator('[data-test="agent-ask-question"]').waitFor()

      await drop()
      await input(page).fill('Something else')
      await ready()

      expect(await panel(page)).toMatchObject({
        user: messages('First'),
        lost: 1,
      })
      expect(await draft(page)).toBe('Something else')
    })
  })

  it('brings back a turn whose save was still under way', async () => {
    // The save's request waits, until a second after the editor is
    // connected again.
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    let inits = 0
    const { page, reconnect } = await open(EMPTY, [text('One.')], {
      fromEditor(message) {
        if (message.type === 'init' && ++inits === 2) {
          setTimeout(release, 1000)
        }
      },
    })
    await page.route(
      (url) => url.pathname === SAVE,
      async (route) => {
        await held
        await route.continue()
      },
    )

    const saving = page.waitForRequest(
      (request) => new URL(request.url()).pathname === SAVE,
    )
    await submitAgentPrompt(page, 'First')
    await waitForAgentReply(page, 'One.')
    await saving

    await reconnect()
    expect(await panel(page)).toEqual({
      ...NOTHING,
      user: messages('First'),
      assistant: ['One.'],
      welcome: 0,
    })
    expect(await messageTexts(page)).toEqual([])
  })

  it(
    'sends a prompt of the editor that waited, to the conversation that came back',
    { timeout: LONG },
    async () => {
      const { page, drop, ready, isReady } = await open(BLOCKS_EDITOR_PATH, [
        text('One.'),
        text('Two.'),
      ])
      await firstTurn(page)
      const [uuid] = await topLevelBlockUuids(page)

      // An attempt that fails gives the time to pick the prompt from the
      // block's menu while there is no connection.
      await drop(1)
      await input(page).evaluate((element) => element.blur())
      await selectBlock(page, uuid!)
      await clickItemDropdownAction(page, 'agent:prompt:blockingen_style_guide')
      expect(await isReady()).toBe(false)
      await ready()

      // The conversation's second reply: the server had it back first.
      await waitForAgentReply(page, 'Two.')
      const shown = await panel(page)
      expect(shown.user).toHaveLength(2)
      expect(shown).toMatchObject({ assistant: ['One.', 'Two.'], lost: 0 })
    },
  )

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
        expect(await panel(page)).toEqual(NOTHING)
        expect(await messageTexts(page)).toHaveLength(1)
        expect(await draft(page)).toBe('Never stored')
      })
    }
  })

  describe('when the server refuses what is stored', () => {
    // Another secret may read the conversation again. One that nothing can
    // read is deleted: the server's reason is changed on its way.
    for (const unreadable of [false, true]) {
      const name = unreadable
        ? 'starts over, and deletes what can never be read again'
        : 'starts over, and keeps the stored conversation'
      it(name, async () => {
        const { page, reconnect } = await open(LIBRARY, [text('One.')], {
          fromServer: (message) =>
            unreadable && message.type === 'conversation_restore_failed'
              ? { ...message, reason: 'unreadable' }
              : message,
        })
        const first = stored(page, 'Kept', 'One.')
        await submitAgentPrompt(page, 'Kept')
        const { uuid } = await first

        await breakStoredSignatures(page)
        const deletes = countMutations(page, 'pbAgentConversationDelete')
        const deleted = unreadable
          ? nextMutation(page, 'pbAgentConversationDelete')
          : null
        await reconnect()

        expect(await panel(page)).toEqual(NOTHING)
        expect(await messageTexts(page)).toHaveLength(1)
        // No turn was running: nothing to give back.
        expect(await draft(page)).toBe('')

        // The message lies over the panel's buttons.
        await dismissMessages(page)
        if (deleted) {
          expect((await deleted).uuid).toBe(uuid)
          await openList(page)
          expect(await entry(page, uuid).count()).toBe(0)
        } else {
          expect(deletes()).toBe(0)
          await openList(page)
          await entry(page, uuid).waitFor()
        }
      })
    }
  })

  it('leaves an empty panel empty', async () => {
    const { page, reconnect } = await open(EMPTY, [
      // The page's latest conversation is restored when the panel opens.
      { type: 'restore' },
      text('One.'),
    ])
    await firstTurn(page)
    await page.locator('[data-test="agent-new-conversation"]').click()
    await page.locator('[data-test="agent-welcome"]').waitFor()

    await reconnect()
    expect(await panel(page)).toEqual(NOTHING)
  })
})
