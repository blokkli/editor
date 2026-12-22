import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  transcriptText,
} from '../../support/agent'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const PATH = editorPath('/en/empty', 'empty')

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

const text = (content: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text: content }],
})

/** The texts of the agent that the panel shows. */
const shown = async (page: Page): Promise<string[]> => {
  const texts = await page
    .locator('[data-test="agent-assistant-message"]')
    .allTextContents()
  return texts.map((content) => content.trim())
}

/** The texts of the agent that the server's conversation has. */
const recorded = async (page: Page): Promise<string[]> => {
  const { messages } = await getAgentTranscript(page)
  return messages
    .filter((row) => row.type === 'agent')
    .map(transcriptText)
    .filter(Boolean)
}

/**
 * The panel shows the texts that the conversation has: each response's, once.
 * No response here reports its tokens, which a provider may leave out.
 */
describe('agent: the text of a response', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })
  const pages: Page[] = []

  beforeAll(() => {
    resetSandbox(sandbox)
  })
  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()))
  })

  const openAgent = async (mockScript: MockScript) => {
    const page = await openEditor(sandbox, 'Anna Keller', PATH, { mockScript })
    pages.push(page)
    await openAgentPanel(page)
    return page
  }

  it('stays when the agent goes on without a tool call', async () => {
    // A plan's step is open: a response that calls no tool is followed by
    // another request, twice at most.
    const page = await openAgent([
      plan,
      text('One.'),
      text('Two.'),
      text('Three.'),
    ])
    await submitAgentPrompt(page, 'Search.')
    await page.locator('[data-test="agent-plan-approve"]').click()

    await expect.poll(() => shown(page)).toEqual(['One.', 'Two.', 'Three.'])
    expect(await recorded(page)).toEqual(['One.', 'Two.', 'Three.'])
  })

  it('is shown once when its request is sent again', async () => {
    // The request fails after the text, both times it is sent.
    const page = await openAgent([
      {
        type: 'agent',
        content: [{ type: 'text', text: 'Let me look.' }],
        error: 'terminated',
      },
    ])
    await submitAgentPrompt(page, 'Search.')
    await page.locator('[data-test="agent-error"]').waitFor()

    expect(await shown(page)).toEqual(['Let me look.'])
    expect(await recorded(page)).toEqual(['Let me look.'])
  })

  it('is shown once when its request fails inside a tool call', async () => {
    // The text before a call is complete, and shown as such while the
    // model writes the call. The request then fails, both times.
    const page = await openAgent([
      {
        type: 'agent',
        content: [
          { type: 'text', text: 'Let me look.' },
          {
            type: 'tool_use',
            id: 'tu_search',
            name: 'search_text',
            input: { query: 'tram', limit: 20 },
          },
        ],
        cutOff: true,
        error: 'terminated',
      },
    ])
    await submitAgentPrompt(page, 'Search.')
    await page.locator('[data-test="agent-error"]').waitFor()

    expect(await shown(page)).toEqual(['Let me look.'])
    expect(await recorded(page)).toEqual(['Let me look.'])
  })
})
