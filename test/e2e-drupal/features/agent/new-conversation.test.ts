import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  answerAgentQuestion,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const PATH = editorPath('/en/empty', 'empty')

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

/** How many rows of each kind the panel's conversation has. */
const rows = (page: Page) =>
  page.evaluate(() => {
    const count = (name: string) =>
      document.querySelectorAll(`[data-test="${name}"]`).length
    return {
      user: count('agent-user-message'),
      assistant: count('agent-assistant-message'),
      tool: count('agent-tool'),
      welcome: count('agent-welcome'),
    }
  })

/**
 * A new conversation while the agent works on the one before: nothing of
 * that one reaches the new one, in the panel as on the server.
 */
describe('agent: a new conversation while the agent works', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })
  const pages: Page[] = []

  beforeAll(() => {
    resetSandbox(sandbox)
  })
  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()))
  })

  it('leaves nothing of a question that waited for its answer', async () => {
    const page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: [question, text('After.')],
    })
    pages.push(page)
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'First')
    const card = page.locator('[data-test="agent-ask-question"]')
    await card.waitFor()

    await page.locator('[data-test="agent-new-conversation"]').click()
    await card.waitFor({ state: 'detached' })
    expect(await rows(page)).toEqual({
      user: 0,
      assistant: 0,
      tool: 0,
      welcome: 1,
    })

    // The new conversation is the server's too: its first message gets the
    // script's first reply.
    await submitAgentPrompt(page, 'Second')
    await answerAgentQuestion(page, 'a')
    await waitForAgentReply(page, 'After.')
    expect(await rows(page)).toEqual({
      user: 1,
      assistant: 2,
      tool: 1,
      welcome: 0,
    })
  })

  it('leaves nothing of a plan that waited for its approval', async () => {
    const page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: [plan, text('After.')],
    })
    pages.push(page)
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'First')
    const shown = page.locator('[data-test="agent-plan"]')
    await page.locator('[data-test="agent-plan-approve"]').waitFor()

    await page.locator('[data-test="agent-new-conversation"]').click()
    await shown.waitFor({ state: 'detached' })
    expect(await rows(page)).toMatchObject({
      user: 0,
      assistant: 0,
      welcome: 1,
    })

    // The new conversation is the server's too: its first message gets the
    // script's first reply, a plan of its own that waits.
    await submitAgentPrompt(page, 'Second')
    await page.locator('[data-test="agent-plan-approve"]').waitFor()
    expect(await rows(page)).toMatchObject({ user: 1, welcome: 0 })
  })

  it("shows no text that was on its way from the conversation's server", async () => {
    const page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: [text('One.')],
    })
    pages.push(page)

    // The socket, with a text of the earlier conversation that reaches the
    // page after its "new conversation", before the server's answer to it.
    let late = () => {}
    const sentLate = new Promise<void>((resolve) => (late = resolve))
    await interceptAgentSocket(page, {
      fromEditor(message, toPage) {
        if (message.type !== 'new_conversation') return
        toPage({ type: 'text_delta', content: 'Late text.' })
        late()
      },
    })

    await openAgentPanel(page)
    await submitAgentPrompt(page, 'First')
    await waitForAgentReply(page, 'One.')

    await page.locator('[data-test="agent-new-conversation"]').click()
    await sentLate
    // The page has the message by now, and has rendered.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
    expect(await rows(page)).toEqual({
      user: 0,
      assistant: 0,
      tool: 0,
      welcome: 1,
    })
  })
})
