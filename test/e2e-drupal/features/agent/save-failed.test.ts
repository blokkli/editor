import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { dismissMessages, messageTexts } from '../../support/overlays'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const text = (value: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text: value }],
})

const SAVE = '/api/graphql_middleware/mutation/pbAgentConversationUpsert'

/**
 * A conversation is stored when a turn ends. When that fails, the user
 * would only find out after a reload: the conversation is then gone, or at
 * an earlier state.
 */
describe('agent: a conversation that could not be saved', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  /** What the next saves are answered with. */
  let answer: 'stored' | 'refused' | 'failed' = 'stored'
  /** How many saves were answered. */
  let saves = 0

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      { mockScript: [text('One.'), text('Two.'), text('Three.')] },
    )
    await page.route(
      (url) => url.pathname === SAVE,
      async (route) => {
        saves++
        if (answer === 'failed') {
          await route.fulfill({ status: 500, body: 'No.' })
          return
        }
        const response = await route.fetch()
        if (answer === 'stored') {
          await route.fulfill({ response })
          return
        }
        // Drupal answers, and says that it didn't store the conversation.
        const body = (await response.json()) as {
          data: { result: { success: boolean } }
        }
        body.data.result.success = false
        await route.fulfill({ response, json: body })
      },
    )
    await openAgentPanel(page)
  })

  afterEach(async () => {
    await dismissMessages(page)
  })

  afterAll(async () => {
    await page.close()
  })

  /** A turn, up to the answer to its save. */
  async function turn(prompt: string, reply: string) {
    const before = saves
    await submitAgentPrompt(page, prompt)
    await waitForAgentReply(page, reply)
    await expect.poll(() => saves).toBeGreaterThan(before)
  }

  it('says nothing when the conversation was stored', async () => {
    await turn('First', 'One.')
    // Longer than the answer takes to reach the panel.
    await page.waitForTimeout(500)
    expect(await messageTexts(page)).toEqual([])
  })

  it('tells the user when Drupal says that it stored nothing', async () => {
    answer = 'refused'
    await turn('Second', 'Two.')
    await expect.poll(() => messageTexts(page)).toHaveLength(1)
  })

  it('tells the user when the request fails', async () => {
    answer = 'failed'
    await turn('Third', 'Three.')
    await expect.poll(() => messageTexts(page)).toHaveLength(1)
  })
})
