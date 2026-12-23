import { ref, readonly, type Ref } from '#imports'
import { protocolsFor, TOKEN_HEADER } from '#blokkli/agent/shared/connection'
import type { ClientMessage, ServerMessage } from '#blokkli/agent/shared/types'
import { routeAgent } from '#blokkli-build/agent-client'

const PING_INTERVAL_MS = 30_000
const RECONNECT_DELAY_MS = 3_000
const MAX_RECONNECT_ATTEMPTS = 10

export type SocketLifecycleHandlers = {
  onOpen?: () => void
  onClose?: () => void
  onError?: (e: Event) => void
  onMaxReconnects?: () => void
  /** The user gets no token, or the server refuses it: it doesn't try again. */
  onUnauthorized?: () => void
}

export type SocketProvider = {
  isConnected: Readonly<Ref<boolean>>
  /** It connects, or will try again. False when it has given up. */
  isConnecting: Readonly<Ref<boolean>>
  send: (msg: ClientMessage) => void
  connect: () => void
  disconnect: () => void
  setMessageHandler: (handler: (data: ServerMessage) => void) => void
  setLifecycleHandlers: (handlers: SocketLifecycleHandlers) => void
}

/**
 * The connection to the agent's server. Each one needs a new token, which
 * `getToken` asks the backend for: null when the user may not use the agent.
 */
export default function socketProvider(
  getToken: () => Promise<string | null>,
): SocketProvider {
  let ws: WebSocket | null = null
  /** The token of the connection that is being opened. */
  let openingWith: string | null = null
  /**
   * Counts the attempts to connect, and what ends one: one that finds
   * another count when it has its token goes no further.
   */
  let attempt = 0
  let isStarting = false
  let pingInterval: number | null = null
  let reconnectTimeout: number | null = null
  let reconnectAttempts = 0

  const isConnected = ref(false)
  const isConnecting = ref(false)

  let messageHandler: ((data: ServerMessage) => void) | null = null
  let lifecycle: SocketLifecycleHandlers = {}

  function setMessageHandler(handler: (data: ServerMessage) => void): void {
    messageHandler = handler
  }

  function setLifecycleHandlers(handlers: SocketLifecycleHandlers): void {
    lifecycle = handlers
  }

  function send(message: ClientMessage): void {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message))
    }
  }

  function detachListeners(socket: WebSocket): void {
    socket.removeEventListener('open', onWebSocketOpen)
    socket.removeEventListener('close', onWebSocketClose)
    socket.removeEventListener('error', onWebSocketError)
    socket.removeEventListener('message', onWebSocketMessage)
  }

  function clearTimers(): void {
    if (pingInterval) {
      window.clearInterval(pingInterval)
      pingInterval = null
    }
    if (reconnectTimeout) {
      window.clearTimeout(reconnectTimeout)
      reconnectTimeout = null
    }
  }

  function onWebSocketOpen(): void {
    isConnected.value = true
    isConnecting.value = false
    openingWith = null
    reconnectAttempts = 0
    pingInterval = window.setInterval(() => {
      send({ type: 'ping' })
    }, PING_INTERVAL_MS)
    lifecycle.onOpen?.()
  }

  function onWebSocketClose(): void {
    if (pingInterval) {
      window.clearInterval(pingInterval)
      pingInterval = null
    }
    isConnected.value = false
    isConnecting.value = true
    lifecycle.onClose?.()

    const refused = openingWith
    openingWith = null
    if (refused) {
      reconnectUnlessRefused(refused)
    } else {
      reconnect()
    }
  }

  /**
   * A connection that didn't open: the browser doesn't say why. A token that
   * the server refuses will be refused the next time too, since the backend
   * signs all of them with the same secret.
   */
  async function reconnectUnlessRefused(token: string): Promise<void> {
    const current = attempt
    const status = await fetch(routeAgent, {
      headers: { [TOKEN_HEADER]: protocolsFor(token).join(', ') },
    }).then(
      (response) => response.status,
      () => null,
    )
    if (current !== attempt) return
    if (status === 401) {
      isConnecting.value = false
      lifecycle.onUnauthorized?.()
    } else {
      reconnect()
    }
  }

  function reconnect(): void {
    reconnectAttempts++
    if (reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
      // The user can ask for more.
      reconnectAttempts = 0
      isConnecting.value = false
      lifecycle.onMaxReconnects?.()
      return
    }

    reconnectTimeout = window.setTimeout(() => {
      if (!isConnected.value) connect()
    }, RECONNECT_DELAY_MS)
  }

  function onWebSocketError(error: Event): void {
    console.error('WebSocket error:', error)
    lifecycle.onError?.(error)
  }

  function onWebSocketMessage(event: MessageEvent): void {
    try {
      const data = JSON.parse(event.data) as ServerMessage
      messageHandler?.(data)
    } catch (error) {
      console.error('Failed to parse WebSocket message:', error)
    }
  }

  async function connect(): Promise<void> {
    if (
      isStarting ||
      (ws &&
        (ws.readyState === WebSocket.OPEN ||
          ws.readyState === WebSocket.CONNECTING))
    ) {
      return
    }

    const current = ++attempt
    isStarting = true
    isConnecting.value = true
    let token: string | null
    try {
      token = await getToken()
    } catch (error) {
      console.error('Failed to obtain agent auth token:', error)
      if (current !== attempt) return
      isStarting = false
      reconnect()
      return
    }
    if (current !== attempt) return
    isStarting = false
    if (!token) {
      isConnecting.value = false
      lifecycle.onUnauthorized?.()
      return
    }

    if (ws) {
      detachListeners(ws)
      ws = null
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${protocol}//${window.location.host}${routeAgent}`

    openingWith = token
    ws = new WebSocket(url, protocolsFor(token))
    ws.addEventListener('open', onWebSocketOpen)
    ws.addEventListener('close', onWebSocketClose)
    ws.addEventListener('error', onWebSocketError)
    ws.addEventListener('message', onWebSocketMessage)
  }

  // Detach listeners before close() so onWebSocketClose does not fire and
  // schedule a reconnect for an intentional teardown.
  function disconnect(): void {
    attempt++
    isStarting = false
    openingWith = null
    clearTimers()
    if (ws) {
      detachListeners(ws)
      ws.close()
      ws = null
    }
    isConnected.value = false
    isConnecting.value = false
  }

  return {
    isConnected: readonly(isConnected),
    isConnecting: readonly(isConnecting),
    send,
    connect,
    disconnect,
    setMessageHandler,
    setLifecycleHandlers,
  }
}
