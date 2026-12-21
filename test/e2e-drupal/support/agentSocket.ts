import type { Page, WebSocketRoute } from 'playwright-core'
import type { ClientMessage, ServerMessage } from '#blokkli/agent/shared/types'

type Hooks = {
  /**
   * Called with each message of the editor, before the server gets it.
   * `toPage` sends the page a message as if the server had sent it.
   */
  fromEditor?: (
    message: ClientMessage,
    toPage: (message: ServerMessage) => void,
  ) => void
  /** What the page gets in place of a message of the server. */
  fromServer?: (message: ServerMessage) => ServerMessage
}

/** The test's place between the editor and the agent's server. */
export type AgentSocket = {
  /**
   * Closes the connection, as a network that fails does. The editor then
   * connects again, every 3 seconds; the first `failing` attempts fail.
   */
  close: (failing?: number) => Promise<void>
  /**
   * Holds back what the server sends from now on: the editor waits for its
   * answer. The returned function lets all of it through, in its order.
   */
  holdServer: () => () => void
}

/**
 * Puts the test between the editor and the agent's server: to change or add
 * a message on its way, or to close the connection. Call it before the
 * agent's panel opens, which is when the editor connects.
 *
 * ```ts
 * const socket = await interceptAgentSocket(page)
 * await openAgentPanel(page)
 * await socket.close()
 * ```
 */
export async function interceptAgentSocket(
  page: Page,
  hooks: Hooks = {},
): Promise<AgentSocket> {
  /** The connection that is open: the page's end and the server's. */
  let open: { page: WebSocketRoute; server: WebSocketRoute } | null = null
  let failing = 0
  /** What the server sent while its messages are held back. */
  let held: (() => void)[] | null = null

  await page.routeWebSocket(/\/api\/blokkli\/agent$/, (socket) => {
    if (failing > 0) {
      failing--
      socket.close()
      return
    }
    const server = socket.connectToServer()
    open = { page: socket, server }

    socket.onMessage((message) => {
      hooks.fromEditor?.(JSON.parse(String(message)), (sent) =>
        socket.send(JSON.stringify(sent)),
      )
      server.send(message)
    })
    server.onMessage((message) => {
      const deliver = () =>
        socket.send(
          hooks.fromServer
            ? JSON.stringify(hooks.fromServer(JSON.parse(String(message))))
            : message,
        )
      if (held) {
        held.push(deliver)
      } else {
        deliver()
      }
    })
  })

  return {
    async close(attempts = 0) {
      if (!open) throw new Error('The editor has no connection to the agent.')
      failing = attempts
      const { page: client, server } = open
      open = null
      await server.close()
      await client.close()
    },
    holdServer() {
      const waiting: (() => void)[] = []
      held = waiting
      return () => {
        if (held === waiting) held = null
        waiting.splice(0).forEach((deliver) => deliver())
      }
    },
  }
}
