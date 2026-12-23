import type { NodeOptions } from 'crossws/adapters/node'
import { defineNitroPlugin } from '#imports'
import { MAX_SOCKET_MESSAGE } from '../../shared/types'

/**
 * Limits how large a message of a WebSocket can be. Node's server otherwise
 * takes 100 MB, all of it in memory before anyone looks at it.
 *
 * Nitro has one such limit, for every WebSocket of the app. A project that
 * needs another one sets it in a plugin of its own, and keeps it.
 */
export default defineNitroPlugin(({ h3App }) => {
  const options: NodeOptions = (h3App.options.websocket ||= {})
  options.serverOptions = {
    maxPayload: MAX_SOCKET_MESSAGE,
    ...options.serverOptions,
  }
})
