import type { Peer } from 'crossws'
import type { ServerMessage } from '../../shared/types'

/**
 * How much may wait for a client to read it, in bytes. It's in the server's
 * memory until then: a client that asks for more and never reads it would
 * fill that.
 */
const MAX_UNREAD = 32_000_000

/**
 * Serialize and send a server message to a connected WebSocket peer. One that
 * leaves too much unread is disconnected instead.
 */
export function send(peer: Peer, message: ServerMessage): void {
  if ((peer.websocket.bufferedAmount ?? 0) > MAX_UNREAD) {
    peer.terminate()
    return
  }
  peer.send(JSON.stringify(message))
}
