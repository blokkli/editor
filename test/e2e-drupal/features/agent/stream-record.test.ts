import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  getAgentStreams,
  openAgentPanel,
  submitAgentPrompt,
} from '../../support/agent'
import {
  resetSandbox,
  sandboxHost,
  seedUuid,
  workerSandbox,
} from '../../support/sandbox'
import { BLOCKS_EDITOR_PATH, openEditor } from '../../support/session'

// The title of the page "Blocks" (content/nodes/blocks.yml).
const TITLE = seedUuid('paragraph', 'first-title')

const RESPONSE = '[[[FIELD:0]]]\n[[[FULL]]]\nRewritten title'

const SCRIPT: MockScript = [
  { type: 'routing', tools: ['delegate_text_rewrite'] },
  { type: 'user', content: 'Rewrite the title.' },
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_rewrite',
        name: 'delegate_text_rewrite',
        input: {
          request: { template: 'rewrite', instruction: 'Make it shorter.' },
          fields: [{ uuid: TITLE, fieldName: 'field_title' }],
        },
      },
    ],
  },
  { type: 'stream', content: RESPONSE },
]

/**
 * A field edit stream is a request of its own, which the conversation's
 * transcript doesn't have. Where the mock is on, the route tells the editor
 * what it sent to the model and what the model wrote, and the editor keeps
 * it with the conversation: the model test stores it.
 *
 * Page lifecycle: one page, and nothing is stored.
 */
describe('agent: the record of a field edit stream', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH, {
      mockScript: SCRIPT,
    })
  })

  afterAll(async () => {
    await page?.close()
  })

  it("keeps a stream's request and response, until the conversation is a new one", async () => {
    await openAgentPanel(page)
    expect(await getAgentStreams(page)).toEqual([])

    await submitAgentPrompt(page, 'Rewrite the title.')
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'visible' })

    const streams = await getAgentStreams(page)
    expect(streams).toHaveLength(1)
    const [stream] = streams
    expect(stream).toMatchObject({
      template: 'rewrite',
      response: RESPONSE,
    })
    expect(stream!.model).toBeTruthy()
    expect(stream!.at).toBeGreaterThan(0)
    // The request as the model got it: the format's rules, and the task.
    expect(stream!.system).toContain('[[[FIELD:')
    expect(`${stream!.system}\n${stream!.message}`).toContain(
      'Make it shorter.',
    )

    await page.locator('[data-test="agent-cancel"]').click()
    await page
      .locator('[data-test="diff-approval-apply"]')
      .waitFor({ state: 'detached' })

    await page.locator('[data-test="agent-new-conversation"]').click()
    await page.locator('[data-test="agent-welcome"]').waitFor()
    expect(await getAgentStreams(page)).toEqual([])
  })
})
