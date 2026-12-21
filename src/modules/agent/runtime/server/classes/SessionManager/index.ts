import type { Peer } from 'crossws'
import { Session } from '../Session'
import type { ServerToolMetadata } from '../../../shared/types'
import {
  AUTH_TOKEN_EXPIRY_SECONDS,
  validateAuthToken,
} from '#blokkli/server/helpers/authToken'

const SESSION_IDLE_TIMEOUT_MS = 5 * 60 * 1000

/**
 * The sessions of the open connections: for each, the conversation that
 * runs on it now.
 */
export class SessionManager {
  private sessions = new Map<
    string,
    { session: Session; peer: Peer; lastActivity: number }
  >()
  /** Maps used token strings to their embedded timestamp (seconds). */
  private usedTokens = new Map<string, number>()
  private pruneTimer = setInterval(() => {
    this.pruneIdleSessions()
    this.pruneTokens()
  }, 60_000)

  constructor(private toolDefinitions: ServerToolMetadata[]) {}

  create(peer: Peer): Session {
    const session = new Session(this.toolDefinitions)
    this.sessions.set(peer.id, { session, peer, lastActivity: Date.now() })
    return session
  }

  /**
   * Another conversation begins on the connection: the session of the one
   * before it is detached, and `next` is the connection's session.
   */
  replace(peerId: string, next: Session): void {
    const entry = this.sessions.get(peerId)
    if (!entry) return
    entry.session.detach()
    entry.session = next
  }

  get(peerId: string): Session | undefined {
    return this.sessions.get(peerId)?.session
  }

  /**
   * Record activity for a peer to prevent idle timeout.
   */
  touch(peerId: string): void {
    const entry = this.sessions.get(peerId)
    if (entry) {
      entry.lastActivity = Date.now()
    }
  }

  /**
   * Validate an auth token for the agent and consume it so it cannot be reused.
   * Returns true only if the token is valid, not expired, and not previously used.
   */
  authenticate(token: string | undefined, authSecret: string): boolean {
    if (!token || !validateAuthToken(token, authSecret, 'agent')) return false

    // Reject reused tokens (replay protection layered on the shared validator).
    this.pruneTokens()
    if (this.usedTokens.has(token)) return false
    const timestamp = parseInt(token.substring(0, token.indexOf(':')), 10)
    this.usedTokens.set(token, timestamp)

    return true
  }

  /** The connection closed: its conversation ends with it. */
  cleanup(peerId: string): void {
    const entry = this.sessions.get(peerId)
    if (entry) {
      entry.session.detach()
      this.sessions.delete(peerId)
    }
  }

  /**
   * Ends the sessions of connections that sent nothing for a while, not
   * even a ping, and closes those connections: an editor that comes back
   * (a laptop that was asleep) finds its connection lost, as it would after
   * any other interruption, and connects again.
   */
  private pruneIdleSessions(): void {
    const cutoff = Date.now() - SESSION_IDLE_TIMEOUT_MS
    for (const [peerId, entry] of this.sessions) {
      if (entry.lastActivity < cutoff) {
        entry.session.detach()
        this.sessions.delete(peerId)
        entry.peer.close()
      }
    }
  }

  private pruneTokens(): void {
    const cutoff = Math.floor(Date.now() / 1000) - AUTH_TOKEN_EXPIRY_SECONDS
    for (const [token, timestamp] of this.usedTokens) {
      if (timestamp < cutoff) {
        this.usedTokens.delete(token)
      }
    }
  }
}
