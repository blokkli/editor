import { createHmac, timingSafeEqual } from 'node:crypto'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { z } from 'zod'
import type {
  ConversationStateSnapshot,
  RestoreRefusal,
} from '../../shared/types'
import { logEntrySchema } from '../classes/ConversationLog'
import type { LogEntry } from '../classes/ConversationLog'

/**
 * The conversation as it is stored between two connections.
 *
 * The server serialises it to one string and signs the whole string with the
 * secret of the backend's tokens (`runtimeConfig.blokkli.authSecret`). The
 * client stores the string and its signature as they are and sends them back;
 * what it sends is only read if the signature fits, so the model's past is
 * what this server recorded.
 *
 * The string is compressed. A state is JSON inside the JSON of a WebSocket
 * message and of the request that saves it: uncompressed, every quote of a
 * tool result would be escaped at each level.
 */
export type StoredState = {
  version: typeof STATE_VERSION
  entries: LogEntry[]
  /** The last number the log made an id from. */
  lastId: number
  /** How many responses the model gave before the log was last cut. */
  turnsBefore: number
  /** The number of the first entry whose reasoning is sent. */
  reasoningFrom: number
  /** How many calls were refused with a handle before the log was last cut. */
  refusedBefore: number
  /**
   * The hash of the system prompt and the tools that the conversation's
   * last request went out with (`RequestHead.hash`). Null before its first
   * request. A restored conversation knows by it whether it goes on with
   * the same ones.
   */
  headHash: string | null
}

/**
 * A state of another version isn't restored. One of a higher version may be
 * restored again once the server is as new as the one that stored it; one of
 * a lower version never is.
 */
const STATE_VERSION = 1

/** No conversation comes near it: a limit for what is inflated. */
const MAX_STATE_BYTES = 64_000_000

const storedStateSchema = z.object({
  version: z.literal(STATE_VERSION),
  entries: z.array(logEntrySchema),
  lastId: z.number().int().nonnegative(),
  turnsBefore: z.number().int().nonnegative(),
  reasoningFrom: z.number().int().nonnegative(),
  refusedBefore: z.number().int().nonnegative(),
  headHash: z.string().nullable(),
})

function sign(state: string, secret: string): string {
  return createHmac('sha256', secret).update(state).digest('hex')
}

function signatureFits(state: string, hash: string, secret: string): boolean {
  // Without a secret, anyone could compute the signature.
  if (!secret) return false
  const expected = Buffer.from(sign(state, secret), 'hex')
  const given = Buffer.from(hash, 'hex')
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/** The state as the client stores it: one string and its signature. */
export function packState(
  state: Omit<StoredState, 'version'>,
  secret: string,
): ConversationStateSnapshot {
  const json = JSON.stringify({ version: STATE_VERSION, ...state })
  const packed = deflateRawSync(json).toString('base64')
  return { state: packed, hash: sign(packed, secret) }
}

/** Why a stored string isn't read as a state. */
export type StateRefusal = Exclude<RestoreRefusal, 'busy'>

/**
 * The state of a stored string, or why it isn't read ({@link RestoreRefusal}).
 * Nothing of the string is read before its signature is known to fit.
 */
export function unpackState(
  snapshot: ConversationStateSnapshot,
  secret: string,
): StoredState | StateRefusal {
  if (!signatureFits(snapshot.state, snapshot.hash, secret)) return 'signature'

  let value: unknown
  try {
    const json = inflateRawSync(Buffer.from(snapshot.state, 'base64'), {
      maxOutputLength: MAX_STATE_BYTES,
    }).toString('utf8')
    value = JSON.parse(json)
  } catch {
    return 'unreadable'
  }

  // The version first: what a newer server stored needn't fit this
  // server's schema.
  const version = z.object({ version: z.number() }).safeParse(value)
  if (version.success && version.data.version > STATE_VERSION) return 'newer'

  const parsed = storedStateSchema.safeParse(value)
  return parsed.success ? parsed.data : 'unreadable'
}
