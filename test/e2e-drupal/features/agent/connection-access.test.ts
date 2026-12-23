import { setup } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  protocolsFor,
  TOKEN_HEADER,
} from '../../../../src/modules/agent/runtime/shared/connection'
import { MAX_SOCKET_MESSAGE } from '../../../../src/modules/agent/runtime/shared/types'
import type { ClientMessage } from '#blokkli/agent/shared/types'
import { openAgentPanel } from '../../support/agent'
import { interceptAgentSocket } from '../../support/agentSocket'
import { resetSandbox, sandboxHost, workerSandbox } from '../../support/sandbox'
import { editorPath, openEditor } from '../../support/session'
import { openSidebar } from '../../support/sidebar'

const PATH = editorPath('/en/empty', 'empty')
const ROUTE = '/api/blokkli/agent'

/** What became of a connection that a test opened. */
type Outcome = {
  opened: boolean
  /** The server's messages. */
  received: string[]
  /** The code it was closed with, or null while it's open. */
  code: number | null
}

/**
 * Who may connect to the agent's server, and how much it takes: whoever can
 * reach the site can reach it.
 */
describe('agent: the access to its server', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })
  const pages: Page[] = []

  beforeAll(() => {
    resetSandbox(sandbox)
  })
  afterEach(async () => {
    await Promise.all(pages.splice(0).map((page) => page.close()))
  })

  async function open(): Promise<Page> {
    const page = await openEditor(sandbox, 'Anna Keller', PATH)
    pages.push(page)
    return page
  }

  const newToken = async (page: Page, purpose = 'agent'): Promise<string> => {
    const token = await page.evaluate(
      (purpose) => window.__BLOKKLI__!.app!.adapter.getAuthToken!(purpose),
      purpose,
    )
    if (!token) throw new Error(`Drupal gave no token for "${purpose}".`)
    return token
  }

  /**
   * Connects from the page, as a script of anyone could, and sends the
   * messages. Resolves when the server has answered as many, or has closed.
   */
  function connect(
    page: Page,
    protocols: string[],
    messages: { json: ClientMessage; padding?: number }[] = [],
  ): Promise<Outcome> {
    return page.evaluate(
      ({ route, protocols, messages }) =>
        new Promise<Outcome>((resolve) => {
          const outcome: Outcome = { opened: false, received: [], code: null }
          const socket = new WebSocket(route, protocols)
          const end = () => {
            socket.onclose = null
            socket.close()
            resolve(outcome)
          }
          socket.onopen = () => {
            outcome.opened = true
            for (const { json, padding = 0 } of messages) {
              const message = { ...json, padding: 'x'.repeat(padding) }
              socket.send(JSON.stringify(message))
            }
            if (!messages.length) end()
          }
          socket.onmessage = (event) => {
            outcome.received.push(JSON.parse(event.data).type)
            end()
          }
          socket.onclose = (event) => {
            outcome.code = event.code
            resolve(outcome)
          }
        }),
      { route: ROUTE, protocols, messages },
    )
  }

  const REFUSED: Outcome = { opened: false, received: [], code: 1006 }
  const OPENED: Outcome = { opened: true, received: [], code: null }

  it('needs a new token of the agent for each connection', async () => {
    const page = await open()
    expect(await connect(page, [])).toEqual(REFUSED)
    expect(await connect(page, ['blokkli-agent'])).toEqual(REFUSED)
    expect(await connect(page, protocolsFor('no:token:agent:0'))).toEqual(
      REFUSED,
    )
    const other = await newToken(page, 'composition')
    expect(await connect(page, protocolsFor(other))).toEqual(REFUSED)

    const token = await newToken(page)
    expect(await connect(page, protocolsFor(token))).toEqual(OPENED)
    expect(await connect(page, protocolsFor(token))).toEqual(REFUSED)
  })

  it('says to a plain request whether it takes the token', async () => {
    const page = await open()
    const ask = (token: string | null) =>
      page.evaluate(
        async ({ route, headers }) => (await fetch(route, { headers })).status,
        {
          route: ROUTE,
          headers: token
            ? { [TOKEN_HEADER]: protocolsFor(token).join(', ') }
            : ({} as Record<string, string>),
        },
      )
    expect(await ask(null)).toBe(401)
    expect(await ask('no:token:agent:0')).toBe(401)
    // It takes this one, but for a WebSocket.
    expect(await ask(await newToken(page))).toBe(426)
  })

  it('closes a connection whose message is too large', async () => {
    const page = await open()
    const transcript = { json: { type: 'get_transcript' } as const }
    expect(
      await connect(page, protocolsFor(await newToken(page)), [
        { ...transcript, padding: MAX_SOCKET_MESSAGE - 1000 },
      ]),
    ).toEqual({ opened: true, received: ['transcript'], code: null })
    expect(
      await connect(page, protocolsFor(await newToken(page)), [
        { ...transcript, padding: MAX_SOCKET_MESSAGE },
      ]),
    ).toEqual({ opened: true, received: [], code: 1009 })
  })

  it('has room for twenty connections to a site', async () => {
    const page = await open()
    /** Opens a connection that stays, or returns false. */
    const stay = async () =>
      page.evaluate(
        ({ route, protocols }) =>
          new Promise<boolean>((resolve) => {
            const socket = new WebSocket(route, protocols)
            socket.onopen = () => resolve(true)
            socket.onclose = () => resolve(false)
          }),
        { route: ROUTE, protocols: protocolsFor(await newToken(page)) },
      )
    const opened = await Promise.all(Array.from({ length: 20 }, stay))
    expect(opened).toEqual(opened.map(() => true))
    expect(await stay()).toBe(false)
    // The agent's other routes have room: this one asks for a token.
    const other = await page.evaluate(
      async (url) => (await fetch(url, { method: 'POST', body: '{}' })).status,
      `${ROUTE}/route`,
    )
    expect(other).toBe(401)

    // They end with their page.
    await page.reload()
    await expect.poll(stay).toBe(true)
  })

  it('tells the user when their token is refused, and leaves it at that', async () => {
    const page = await open()
    let attempts = 0
    let isRefused = true
    page.on('websocket', (socket) => {
      if (socket.url().endsWith(ROUTE)) attempts++
    })
    // As when Drupal signs with another secret than Nuxt's server knows.
    await page.route('**/paragraphsBlokkliAuthToken*', async (route) => {
      const response = await route.fetch()
      const body = await response.text()
      await route.fulfill({
        response,
        body: isRefused
          ? body.replace(/:[0-9a-f]{64}"/, `:${'0'.repeat(64)}"`)
          : body,
      })
    })
    await openSidebar(page, 'agent')
    const error = page.locator('[data-test="agent-error"]')
    await error.waitFor()
    // It would try again after 3 seconds.
    await page.waitForTimeout(3500)
    expect(attempts).toBe(1)
    expect(await error.count()).toBe(1)

    isRefused = false
    await error.locator('[data-test="agent-error-retry"]').click()
    await page.locator('[data-test="agent-welcome"]').waitFor()
    expect(attempts).toBe(2)
    expect(await error.count()).toBe(0)
  })

  it('connects again when the user asks for it, after it gave up', async () => {
    const page = await open()
    let isRefused = false
    await page.route('**/paragraphsBlokkliAuthToken*', async (route) => {
      const response = await route.fetch()
      const body = await response.text()
      await route.fulfill({
        response,
        body: isRefused
          ? body.replace(/:[0-9a-f]{64}"/, `:${'0'.repeat(64)}"`)
          : body,
      })
    })
    const socket = await interceptAgentSocket(page)
    await openAgentPanel(page)
    const error = page.locator('[data-test="agent-error"]')
    const reconnecting = page.locator('[data-test="agent-reconnecting"]')

    isRefused = true
    await socket.close()
    await reconnecting.waitFor()
    await error.waitFor()
    await reconnecting.waitFor({ state: 'detached' })

    isRefused = false
    await error.locator('[data-test="agent-error-retry"]').click()
    await expect
      .poll(() => page.locator('[data-test="agent-more"]').isEnabled())
      .toBe(true)
    expect(await error.count()).toBe(0)
  })

  it('knows a connection from the one that closed before it', async () => {
    const page = await open()
    const begun: string[] = []
    const socket = await interceptAgentSocket(page, {
      fromEditor(message) {
        if (message.type === 'init') begun.push(message.type)
      },
    })
    // The editor reads the page before it begins: the first connection
    // closes meanwhile.
    const waiting: (() => void)[] = []
    await page.route('**/pbSearchTabs*', async (route) => {
      await new Promise<void>((resolve) => waiting.push(resolve))
      await route.continue()
    })
    await openSidebar(page, 'agent')
    await expect.poll(() => waiting.length).toBe(1)
    await socket.close()
    await expect.poll(() => waiting.length).toBe(2)
    for (const go of waiting) go()

    await openAgentPanel(page)
    expect(begun).toEqual(['init'])
  })
})
