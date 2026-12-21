import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { nextMutation } from '../../support/mutations'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'

const PATH = editorPath('/en/empty', 'empty')

/** A call that the server refuses: no tool has this name. */
const madeUp = (n: number): MockScript[number] => ({
  type: 'agent',
  content: [
    { type: 'tool_use', id: `tu_${n}`, name: `no_such_tool_${n}`, input: {} },
  ],
})

/** A response that reaches its output limit inside its call. */
const cutOffCall = (n: number): MockScript[number] => ({
  type: 'agent',
  content: [
    { type: 'text', text: `Attempt ${n}.` },
    {
      type: 'tool_use',
      id: `tu_cut_${n}`,
      name: 'search_text',
      input: { query: 'tram', limit: 20 },
    },
  ],
  cutOff: true,
})

const script: MockScript = [
  // The first message: a reply that reaches the output limit.
  {
    type: 'agent',
    content: [{ type: 'text', text: 'A long re' }],
    cutOff: true,
  },
  // The second: five responses in a row without a call that succeeded.
  madeUp(1),
  madeUp(2),
  madeUp(3),
  madeUp(4),
  madeUp(5),
  // The third: two responses in a row that are cut off inside a call. A
  // turn that didn't end after the five above would go on with these.
  cutOffCall(1),
  cutOffCall(2),
]

/** The panel's messages and notices, in their order. */
function shown(page: Page): Promise<string[]> {
  return page
    .locator(
      '[data-test="agent-user-message"], [data-test="agent-assistant-message"], [data-test="agent-notice"]',
    )
    .evaluateAll((elements) =>
      elements.map(
        (el) =>
          el.getAttribute('data-test-notice') ??
          (el.getAttribute('data-test') === 'agent-user-message'
            ? 'user'
            : 'assistant'),
      ),
    )
}

/**
 * A turn that doesn't end with a reply the model finished says so in the
 * panel: the reply was cut off at the output limit, or the server ended the
 * turn since its responses got nowhere. Without the line the assistant just
 * stops, and nothing says why.
 */
describe('agent: a turn that ends otherwise than with a finished reply', async () => {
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

  it('says that a reply was cut off', async () => {
    await submitAgentPrompt(page, 'Tell me everything.')
    await waitForAgentReply(page, 'A long re')

    await expect
      .poll(() => shown(page))
      .toEqual(['user', 'assistant', 'reply_cut_off'])
  })

  it('says that the assistant stopped after attempts that failed', async () => {
    await submitAgentPrompt(page, 'Change the page.')

    // The server refused each call itself: the panel has no row of them.
    await expect
      .poll(() => shown(page))
      .toEqual(['user', 'assistant', 'reply_cut_off', 'user', 'calls_failed'])
    // The turn is over: the panel takes the next message.
    await page.locator('[data-test="agent-cancel"]').waitFor({
      state: 'detached',
    })
  })

  it('says that the assistant stopped after responses that were too long', async () => {
    // Saved after the turn: the save with the line.
    const saved = nextMutation(page, 'pbAgentConversationUpsert', (variables) =>
      variables.dataUser.includes('calls_cut_off'),
    )
    await submitAgentPrompt(page, 'Build the page.')

    await expect
      .poll(() => shown(page))
      .toEqual([
        'user',
        'assistant',
        'reply_cut_off',
        'user',
        'calls_failed',
        'user',
        'assistant',
        'assistant',
        'calls_cut_off',
      ])
    await saved
  })

  it('keeps the lines with the stored conversation', async () => {
    await page.close()
    // The script's `restore` entry: the page's latest conversation is loaded.
    page = await openEditor(sandbox, 'Anna Keller', PATH, {
      mockScript: [{ type: 'restore' }],
    })
    // Not `openAgentPanel`, which starts a new conversation.
    await openSidebar(page, 'agent')

    await expect
      .poll(() => shown(page))
      .toEqual([
        'user',
        'assistant',
        'reply_cut_off',
        'user',
        'calls_failed',
        'user',
        'assistant',
        'assistant',
        'calls_cut_off',
      ])
  })
})
