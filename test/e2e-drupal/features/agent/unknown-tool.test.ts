import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type {
  ClientMessage,
  MockScript,
  ServerMessage,
} from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const text = (value: string): MockScript[number] => ({
  type: 'agent',
  content: [{ type: 'text', text: value }],
})

const script: MockScript = [
  // The first message: a tool that doesn't exist.
  {
    type: 'agent',
    content: [
      { type: 'text', text: 'Trying.' },
      { type: 'tool_use', id: 'tu_made_up', name: 'no_such_tool', input: {} },
    ],
  },
  text('Without it then.'),
  // The second: one of the editor's tools, whose call the test renames on
  // its way to the editor.
  {
    type: 'agent',
    content: [
      {
        type: 'tool_use',
        id: 'tu_search',
        name: 'search_text',
        input: { query: 'tram', limit: 20 },
      },
    ],
  },
  text('Searched.'),
]

/**
 * The server waits for the result of a call without a limit, so a call that
 * nothing answers leaves the agent working until the user stops it.
 */
describe('agent: a call for a tool that the editor does not have', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page
  /** The calls the server sent to the editor, as the editor got them. */
  const calls: Extract<ServerMessage, { type: 'tool_call' }>[] = []
  /** The results the editor sent. */
  const results: Extract<ClientMessage, { type: 'tool_result' }>[] = []
  /** The name the next calls reach the editor with. */
  let renamed: string | null = null

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(
      sandbox,
      'Anna Keller',
      editorPath('/en/empty', 'empty'),
      { mockScript: script },
    )
    await interceptAgentSocket(page, {
      fromEditor(message) {
        if (message.type === 'tool_result') results.push(message)
      },
      fromServer(message) {
        if (message.type !== 'tool_call') return message
        const call = renamed ? { ...message, tool: renamed } : message
        calls.push(call)
        return call
      },
    })
    await openAgentPanel(page)
  })

  afterAll(async () => {
    await page.close()
  })

  it('is refused by the server when the tool does not exist', async () => {
    await submitAgentPrompt(page, 'First')
    await waitForAgentReply(page, 'Without it then.')

    expect(calls).toEqual([])
  })

  it('is answered with an error when it reaches the editor', async () => {
    renamed = 'no_such_tool'
    await submitAgentPrompt(page, 'Second')
    await waitForAgentReply(page, 'Searched.')

    expect(calls.map((call) => call.tool)).toEqual(['no_such_tool'])
    expect(results).toEqual([
      {
        type: 'tool_result',
        callId: calls[0]!.callId,
        result: null,
        error: 'Unknown tool: no_such_tool',
      },
    ])
  })
})
