import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import {
  interceptAgentSocket,
  type AgentSocket,
} from '../../support/agentSocket'
import { nextMutation } from '../../support/mutations'
import { dismissMessages } from '../../support/overlays'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const text = (value: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text: value }],
})

const LOAD = '/api/graphql_middleware/query/pbAgentConversation'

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
      welcome: all('agent-welcome').length,
    }
  })

/** What {@link panel} has for these messages of the user. */
const messages = (...texts: string[]) =>
  texts.map((value) => expect.stringMatching(new RegExp(`${value}$`)))

/** The stored conversations that the open list shows, by their ids. */
const listed = (page: Page) =>
  page
    .locator('[data-test="agent-conversation"]')
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-test-uuid')),
    )

/**
 * The list of the stored conversations: opening one of them, and deleting.
 * The mock's reply is the number of replies that the conversation has, so a
 * reply tells which conversation the server holds.
 *
 * One page, and each test goes on with what the one before it left.
 */
describe('agent: the stored conversations', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  let socket: AgentSocket
  /** How often the editor asked the server for a stored conversation. */
  let restores = 0
  let alpha = ''
  let beta = ''

  /** A turn of a conversation, and the id it's stored under. */
  async function turn(prompt: string, reply: string): Promise<string> {
    const stored = nextMutation(
      page,
      'pbAgentConversationUpsert',
      (variables) =>
        variables.dataUser.includes(prompt) &&
        variables.dataUser.includes(reply),
    )
    await submitAgentPrompt(page, prompt)
    return (await stored).uuid
  }

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      { mockScript: [text('One.'), text('Two.'), text('Three.')] },
    )
    socket = await interceptAgentSocket(page, {
      fromEditor(message) {
        if (message.type === 'restore_conversation') restores++
      },
    })
    await openAgentPanel(page)

    alpha = await turn('Alpha', 'One.')
    await page.locator('[data-test="agent-new-conversation"]').click()
    beta = await turn('Beta', 'One.')
  })

  afterEach(async () => {
    await dismissMessages(page)
    if (await page.locator('[data-test="panel-sheet-close"]').count()) {
      await closeList()
    }
  })

  /** Closes the list, and waits until it has left. */
  async function closeList() {
    const close = page.locator('[data-test="panel-sheet-close"]')
    await close.click()
    await close.waitFor({ state: 'detached' })
  }

  afterAll(async () => {
    await page.close()
  })

  /** Opens the list of the stored conversations. */
  async function openList() {
    // The menu stays open once it was opened.
    const show = page.locator('[data-test="agent-show-conversations"]')
    if (!(await show.isVisible())) {
      await page.locator('[data-test="agent-more"]').click()
    }
    await show.click()
    await page.locator('[data-test="agent-conversation"]').first().waitFor()
  }

  const entry = (uuid: string) =>
    page.locator(`[data-test="agent-conversation"][data-test-uuid="${uuid}"]`)

  const remove = (uuid: string) =>
    entry(uuid).locator('[data-test="agent-conversation-delete"]')

  const input = () => page.locator('[data-test="agent-input"] textarea')

  it('shows a conversation when the server has it, and takes no message before', async () => {
    await openList()
    const before = restores
    const release = socket.holdServer()
    await entry(alpha).click()
    await expect.poll(() => restores).toBe(before + 1)

    // The server hasn't answered: the panel shows what it showed, and a
    // message stays in the input.
    await input().fill('Next')
    await input().press('Enter')
    expect(await page.locator('[data-test="agent-submit"]').isDisabled()).toBe(
      true,
    )
    expect(await panel(page)).toMatchObject({ user: messages('Beta') })
    expect(await input().inputValue()).toBe('Next')

    release()
    await expect
      .poll(async () => (await panel(page)).user)
      .toEqual(messages('Alpha'))
    // The list closes with it.
    await entry(alpha).waitFor({ state: 'detached' })
    expect(await input().inputValue()).toBe('Next')

    // The server has it: the message gets the conversation's second reply.
    await page.locator('[data-test="agent-submit"]').click()
    await waitForAgentReply(page, 'Two.')
    expect(await panel(page)).toMatchObject({
      user: messages('Alpha', 'Next'),
      assistant: ['One.', 'Two.'],
    })
  })

  it('deletes another conversation and leaves the one that is shown', async () => {
    await openList()
    const deleted = nextMutation(page, 'pbAgentConversationDelete')
    await remove(beta).click()
    expect((await deleted).uuid).toBe(beta)
    await expect.poll(() => listed(page)).toEqual([alpha])

    await closeList()
    expect(await panel(page)).toMatchObject({
      user: messages('Alpha', 'Next'),
      welcome: 0,
    })
    // On the server too: its third reply follows.
    await turn('More', 'Three.')
  })

  it('opens no conversation after the user deleted the one that was shown', async () => {
    await page.locator('[data-test="agent-new-conversation"]').click()
    const gamma = await turn('Gamma', 'One.')

    // The stored conversation is on its way to the editor.
    let arrive = () => {}
    const waiting = new Promise<void>((resolve) => (arrive = resolve))
    let arrived = () => {}
    const loaded = new Promise<void>((resolve) => (arrived = resolve))
    await page.route(
      (url) => url.pathname === LOAD,
      async (route) => {
        const response = await route.fetch()
        await waiting
        await route.fulfill({ response })
        arrived()
      },
      { times: 1 },
    )

    await openList()
    const before = restores
    const request = page.waitForRequest(
      (request) => new URL(request.url()).pathname === LOAD,
    )
    await entry(alpha).click()
    await request

    // Meanwhile the user deletes the conversation that the panel shows.
    const deleted = nextMutation(page, 'pbAgentConversationDelete')
    await remove(gamma).click()
    expect((await deleted).uuid).toBe(gamma)
    await page.locator('[data-test="agent-welcome"]').waitFor()

    arrive()
    await loaded
    // The editor has it by now, and has rendered.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
    expect(restores).toBe(before)
    expect(await panel(page)).toEqual({ user: [], assistant: [], welcome: 1 })

    // The server has the new conversation too: its first reply.
    await closeList()
    await turn('Fresh', 'One.')
    expect(await panel(page)).toMatchObject({ user: messages('Fresh') })
  })

  it('starts a new conversation when the one that is shown is deleted', async () => {
    await openList()
    const shown = (await listed(page)).find((uuid) => uuid !== alpha)!
    const deleted = nextMutation(page, 'pbAgentConversationDelete')
    await remove(shown).click()
    expect((await deleted).uuid).toBe(shown)

    await expect.poll(() => listed(page)).toEqual([alpha])
    expect(await panel(page)).toEqual({ user: [], assistant: [], welcome: 1 })

    await closeList()
    await turn('Again', 'One.')
  })
})
