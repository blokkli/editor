import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  expectAgentTokenUsage,
  getAgentTranscript,
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

// What each scripted response reports: the first writes the cache, the
// second reads it.
const FIRST = {
  inputTokens: 100,
  outputTokens: 10,
  cacheCreationInputTokens: 900,
  cacheReadInputTokens: 0,
}
const SECOND = {
  inputTokens: 20,
  outputTokens: 5,
  cacheCreationInputTokens: 0,
  cacheReadInputTokens: 900,
}

const script: MockScript = [
  { type: 'user', content: 'Hello' },
  { type: 'agent', content: [{ type: 'text', text: 'Hi.' }], usage: FIRST },
  { type: 'user', content: 'And now?' },
  {
    type: 'agent',
    content: [{ type: 'text', text: 'Nothing.' }],
    usage: SECOND,
  },
]

/**
 * The transcript logs every request to the model: what it changed of the
 * request before it (the prefix guard's verdict), how it ended and its
 * tokens. A scripted response reports the tokens of its entry.
 */
describe('agent: the request log', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      { mockScript: script },
    )
  })

  afterAll(async () => {
    await page.close()
  })

  it('logs each request with its verdict and its tokens', async () => {
    await openAgentPanel(page)
    await submitAgentPrompt(page, 'Hello')
    await waitForAgentReply(page, 'Hi.')
    await submitAgentPrompt(page, 'And now?')
    await waitForAgentReply(page, 'Nothing.')

    // Before the transcript, whose panel covers the menu.
    await expectAgentTokenUsage(page, {
      inputTokens: FIRST.inputTokens + SECOND.inputTokens,
      outputTokens: FIRST.outputTokens + SECOND.outputTokens,
    })

    const { requests, refusedForShape } = await getAgentTranscript(page)
    expect(
      requests.map(({ messages, verdict, stopReason, usage }) => ({
        messages,
        verdict,
        stopReason,
        usage,
      })),
    ).toEqual([
      {
        messages: 1,
        verdict: { unchanged: true, baseline: 'new', changes: [] },
        stopReason: 'end_turn',
        usage: FIRST,
      },
      {
        messages: 3,
        verdict: { unchanged: true, changes: [] },
        stopReason: 'end_turn',
        usage: SECOND,
      },
    ])
    expect(refusedForShape).toBe(0)
  })
})
