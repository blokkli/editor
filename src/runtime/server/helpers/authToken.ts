import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * The tokens with which the backend lets a user into a route of Nuxt's server:
 * the agent's WebSocket and routes (purpose `agent`), the compile route of
 * compositions (purpose `composition`). The adapter gets one with
 * `getAuthToken(purpose)`; the backend makes it only for a user with the
 * purpose's permission, signed with the secret it shares with this server
 * (`runtimeConfig.blokkli.authSecret`).
 */

/** Seconds a token remains valid after it was made. */
export const AUTH_TOKEN_EXPIRY_SECONDS = 300

/**
 * A token for a purpose, as the backend makes it: for a tool that holds the
 * secret itself (the CLI's `composition compile`).
 */
export function createAuthToken(secret: string, purpose: string): string {
  const timestamp = Math.floor(Date.now() / 1000)
  const nonce = randomBytes(8).toString('hex')
  const payload = `${timestamp}:${nonce}:${purpose}`
  const hmac = createHmac('sha256', secret).update(payload).digest('hex')
  return `${payload}:${hmac}`
}

/**
 * Validate a token for a purpose: `<timestamp>:<nonce>:<purpose>:<hmac>`, the
 * HMAC-SHA256 of the first three parts with the secret. Valid for its purpose
 * only, and for five minutes. The nonce keeps two tokens of the same second
 * apart.
 *
 * Does NOT track one-time use: the agent's `SessionManager` layers its replay
 * check on top. Returns false (never throws) on an empty secret and on any
 * malformed input.
 */
export function validateAuthToken(
  token: unknown,
  secret: string,
  purpose: string,
): boolean {
  if (!secret || !purpose || typeof token !== 'string') return false

  const parts = token.split(':')
  if (parts.length !== 4) return false
  const [timestamp, nonce, tokenPurpose, providedHmac] = parts as [
    string,
    string,
    string,
    string,
  ]
  if (!/^\d+$/.test(timestamp) || !nonce || tokenPurpose !== purpose) {
    return false
  }

  const now = Math.floor(Date.now() / 1000)
  if (Math.abs(now - parseInt(timestamp, 10)) > AUTH_TOKEN_EXPIRY_SECONDS) {
    return false
  }

  const expectedHmac = createHmac('sha256', secret)
    .update(`${timestamp}:${nonce}:${tokenPurpose}`)
    .digest('hex')

  if (providedHmac.length !== expectedHmac.length) return false

  try {
    return timingSafeEqual(
      Buffer.from(providedHmac, 'hex'),
      Buffer.from(expectedHmac, 'hex'),
    )
  } catch {
    return false
  }
}
