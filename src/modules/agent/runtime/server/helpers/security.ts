import { createHmac, timingSafeEqual } from 'node:crypto'
import type {
  ConversationStateSnapshot,
  GenericMessage,
} from '../../shared/types'

/**
 * Conversation-state tamper detection: an HMAC of the messages with the
 * secret of the backend's tokens (`runtimeConfig.blokkli.authSecret`). Fails
 * closed on a missing secret. The tokens themselves are checked by
 * `validateAuthToken` (`#blokkli/server/helpers/authToken`).
 */

/**
 * Compute an HMAC-SHA256 hash for a conversation state snapshot.
 */
export function computeStateHash(
  messages: GenericMessage[],
  activatedLazyTools: string[],
  secret: string,
): string {
  const payload =
    JSON.stringify(messages) + '|' + JSON.stringify(activatedLazyTools)
  return createHmac('sha256', secret).update(payload).digest('hex')
}

/**
 * Verify the HMAC hash of a conversation state snapshot.
 * Uses timing-safe comparison to prevent timing attacks.
 */
export function verifyStateHash(
  snapshot: ConversationStateSnapshot,
  secret: string,
): boolean {
  // Fail closed when no secret is configured. An empty secret still produces a
  // deterministic HMAC that the client could reproduce, so without this guard
  // forged conversation state would verify. Mirrors the auth-token path, which
  // also rejects on `!authSecret`.
  if (!secret) return false

  const expected = computeStateHash(
    snapshot.messages,
    snapshot.activatedLazyTools,
    secret,
  )
  if (expected.length !== snapshot.hash.length) return false
  try {
    return timingSafeEqual(
      Buffer.from(expected, 'hex'),
      Buffer.from(snapshot.hash, 'hex'),
    )
  } catch {
    return false
  }
}
