import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript, RestoreRefusal } from '#blokkli/agent/shared/types'
import {
  breakStoredSignatures,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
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
 * What the server's refusal is changed to: another reason, or an error in
 * its place. Null leaves it as it is.
 */
type Answer = RestoreRefusal | 'error' | null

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
  /**
   * What the server's refusal is changed to, on its way to the page:
   * another reason, or an error in its place. Not changed when null.
   */
  let answer: Answer = null

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      { mockScript: [text('One.'), text('Two.'), text('Three.')] },
    )

    await interceptAgentSocket(page, {
      fromServer(message) {
        if (message.type !== 'conversation_restore_failed' || !answer) {
          return message
        }
        return answer === 'error'
          ? { type: 'error', errorType: 'bad_request', message: 'No.' }
          : { ...message, reason: answer }
      },
    })

    await breakStoredSignatures(page)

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

  /** Closes the list, and waits until it has left. */
  async function closeList() {
    const close = page.locator('[data-test="panel-sheet-close"]')
    await close.click()
    await close.waitFor({ state: 'detached' })
  }

  // Refusals after which the stored conversation may be opened again
  // later: by another secret, by a newer server, when the agent is done.
  // And a refusal that comes as an error.
  const kept: [string, Answer][] = [
    ["its signature doesn't fit", null],
    ['a newer server stored it', 'newer'],
    ['the agent is busy', 'busy'],
    ['the server answers with an error', 'error'],
  ]
  for (const [why, changed] of kept) {
    it(`keeps both sides where they were when ${why}`, async () => {
      answer = changed
      const deletes = countMutations(page, 'pbAgentConversationDelete')
      await openList()
      await entry(alpha).click()

      await expect.poll(() => messageTexts(page)).toHaveLength(1)
      expect(await userMessages(page)).toEqual(messages('Beta'))
      // The error is the restore's: it's no row of the conversation.
      expect(await page.locator('[data-test="agent-error"]').count()).toBe(0)
      expect(await listed(page)).toContain(alpha)
      expect(deletes()).toBe(0)
      // The agent takes messages again.
      await closeList()
      expect(await page.locator('[data-test="agent-more"]').isDisabled()).toBe(
        false,
      )
    })
  }

  it('has left the server with the conversation it had', async () => {
    // Its second reply.
    await submitAgentPrompt(page, 'Again')
    await waitForAgentReply(page, 'Two.')
    expect(await userMessages(page)).toEqual(messages('Beta', 'Again'))
  })

  // Last: the stored conversation is gone after it.
  it('deletes a stored conversation that can never be read again', async () => {
    answer = 'unreadable'
    const deleted = nextMutation(page, 'pbAgentConversationDelete')
    await openList()
    await entry(alpha).click()

    expect((await deleted).uuid).toBe(alpha)
    await expect.poll(() => messageTexts(page)).toHaveLength(1)
    await expect.poll(() => listed(page)).not.toContain(alpha)
    expect(await userMessages(page)).toEqual(messages('Beta', 'Again'))
  })
})
