import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { MockScript } from '#blokkli/agent/shared/types'
import {
  openAgentPanel,
  submitAgentPrompt,
  waitForAgentReply,
} from '../../support/agent'
import { openSidebar } from '../../support/sidebar'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'

const PATH = editorPath('/en/empty', 'empty')
const PROMPT = 'Write a long text.'
const END = 'The end of the long reply.'
// 1.5 MB of text. The save has it twice: in what the model was sent, and in
// what the panel shows.
const REPLY = 'Lorem ipsum dolor sit amet. '.repeat(54_000) + END
const SAVE = '/api/graphql_middleware/mutation/pbAgentConversationUpsert'

/**
 * A conversation is stored whole, as it was sent to the model: a long one is
 * megabytes. Its save is one request through nginx, Nuxt's server and Drupal,
 * each with a limit of its own for a request's size: nuxt-security's default
 * is 2 MB, which the sandbox raises for this one route.
 *
 * The second test reads what the first one saved.
 */
describe('agent: a long conversation', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  const pages: Page[] = []

  beforeAll(() => {
    resetSandbox(sandbox)
  })

  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()))
  })

  async function open(mockScript: MockScript): Promise<Page> {
    const page = await openEditor(sandbox, 'Anna Keller', PATH, { mockScript })
    pages.push(page)
    return page
  }

  it('is saved', async () => {
    const writer = await open([
      { type: 'user', content: PROMPT },
      { type: 'agent', content: [{ type: 'text', text: REPLY }] },
    ])
    // The save after the turn: the one with the reply.
    const saved = writer.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === SAVE &&
        (response.request().postData()?.includes(END) ?? false),
    )
    await openAgentPanel(writer)
    await submitAgentPrompt(writer, PROMPT)

    const response = await saved
    expect(response.request().postData()!.length).toBeGreaterThan(3_000_000)
    expect(response.status()).toBe(200)
  })

  it('is restored', async () => {
    const reader = await open([{ type: 'restore' }])
    await openSidebar(reader, 'agent')
    await waitForAgentReply(reader, END)
  })
})
