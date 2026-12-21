import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { countMutations, nextMutation } from '../../support/mutations'
import { dismissMessages, messageTexts } from '../../support/overlays'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const text = (value: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text: value }],
})

/**
 * The messages of the user that the panel shows: each bubble's text, which
 * has its buttons' labels before the message.
 */
const userMessages = (page: Page) =>
  page
    .locator('[data-test="agent-user-message"]')
    .evaluateAll((elements) =>
      elements.map((element) => (element.textContent ?? '').trim()),
    )

/** What {@link userMessages} returns for these messages. */
const messages = (...texts: string[]) =>
  texts.map((text) => expect.stringMatching(new RegExp(`${text}$`)))

/** The stored conversations that the open list shows, by their ids. */
const listed = (page: Page) =>
  page
    .locator('[data-test="agent-conversation"]')
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-test-uuid')),
    )

/**
 * A stored conversation that the server refuses to restore. The page shows
 * a conversation ("Beta") and has an earlier one stored ("Alpha"), whose
 * stored signature the test changes on its way to the editor.
 */
describe('agent: a stored conversation that the server refuses', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  /** The id of the earlier conversation. */
  let alpha = ''
  /** The reason the server's refusal is changed to, on its way to the page. */
  let reason: string | null = null

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      { mockScript: [text('One.'), text('Two.'), text('Three.')] },
    )

    await page.routeWebSocket(/\/api\/blokkli\/agent$/, (socket) => {
      const server = socket.connectToServer()
      server.onMessage((message) => {
        const data = JSON.parse(String(message)) as {
          type: string
          reason?: string
        }
        if (data.type === 'conversation_restore_failed' && reason) {
          socket.send(JSON.stringify({ ...data, reason }))
          return
        }
        socket.send(message)
      })
    })

    // The stored conversation reaches the editor with another signature
    // than the server gave it.
    await page.route(
      (url) =>
        url.pathname === '/api/graphql_middleware/query/pbAgentConversation',
      async (route) => {
        const response = await route.fetch()
        const body = (await response.json()) as {
          data: { conversation: { hash: string } | null }
        }
        if (body.data.conversation) {
          body.data.conversation.hash = 'a'.repeat(64)
        }
        await route.fulfill({ response, json: body })
      },
    )

    await openAgentPanel(page)

    // Each is stored when its turn has ended, with the reply.
    const stored = (prompt: string) =>
      nextMutation(
        page,
        'pbAgentConversationUpsert',
        (variables) =>
          variables.dataUser.includes(prompt) &&
          variables.dataUser.includes('One.'),
      )

    const first = stored('Alpha')
    await submitAgentPrompt(page, 'Alpha')
    alpha = (await first).uuid

    await page.locator('[data-test="agent-new-conversation"]').click()
    const second = stored('Beta')
    await submitAgentPrompt(page, 'Beta')
    await second
  })

  afterEach(async () => {
    await dismissMessages(page)
  })

  afterAll(async () => {
    await page.close()
  })

  /** Opens the list of the stored conversations. */
  async function openList() {
    if (await page.locator('[data-test="agent-conversation"]').count()) return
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

  it('keeps both sides where they were, and the stored conversation', async () => {
    const deletes = countMutations(page, 'pbAgentConversationDelete')
    await openList()
    await entry(alpha).click()

    await expect.poll(() => messageTexts(page)).toHaveLength(1)
    expect(await userMessages(page)).toEqual(messages('Beta'))
    expect(await listed(page)).toContain(alpha)
    expect(deletes()).toBe(0)

    // The server has the same conversation as the panel: its second reply.
    await page.locator('[data-test="panel-sheet-close"]').click()
    await submitAgentPrompt(page, 'Again')
    await waitForAgentReply(page, 'Two.')
    expect(await userMessages(page)).toEqual(messages('Beta', 'Again'))
  })

  // Last: the stored conversation is gone after it.
  it('deletes a stored conversation that can never be read again', async () => {
    reason = 'unreadable'
    const deleted = nextMutation(page, 'pbAgentConversationDelete')
    await openList()
    await entry(alpha).click()

    expect((await deleted).uuid).toBe(alpha)
    await expect.poll(() => messageTexts(page)).toHaveLength(1)
    await expect.poll(() => listed(page)).not.toContain(alpha)
    expect(await userMessages(page)).toEqual(messages('Beta', 'Again'))
  })
})
