// Whether a stored composition was signed by our compiler: WebCrypto, in the
// browser and in Node alike. No imports outside this folder.

import type { StoredComposition } from './format'

/** A public key of the renderer's list: its id, and its SPKI (DER, base64). */
export type CompositionPublicKey = { kid: string; spki: string }

/**
 * - `verified`: signed with a key of the list.
 * - `revoked`: signed with a key that was revoked: the tree renders, not the
 *   CSS.
 * - `invalid`: no key of the list verifies it: it renders nothing.
 * - `unsupported`: the browser can't verify (an http origin has no
 *   `crypto.subtle`): it renders nothing.
 */
export type VerifyOutcome = 'verified' | 'revoked' | 'invalid' | 'unsupported'

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  return fromBase64(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
}

const importedKeys = new Map<string, Promise<CryptoKey | null>>()
const outcomes = new Map<string, Promise<VerifyOutcome>>()

/** The results are cached per signature: copies of a composition verify once. */
const MAX_CACHED = 500

function importKey(
  key: CompositionPublicKey,
  subtle: SubtleCrypto,
): Promise<CryptoKey | null> {
  const cacheKey = key.kid + ':' + key.spki
  let imported = importedKeys.get(cacheKey)
  if (!imported) {
    imported = subtle
      .importKey(
        'spki',
        fromBase64(key.spki),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      )
      .catch(() => null)
    importedKeys.set(cacheKey, imported)
  }
  return imported
}

async function verify(
  stored: StoredComposition,
  publicKey: CompositionPublicKey | undefined,
  revokedKeys: string[],
  subtle: SubtleCrypto,
): Promise<VerifyOutcome> {
  if (!publicKey) return 'invalid'
  const key = await importKey(publicKey, subtle)
  if (!key) return 'invalid'
  try {
    const valid = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      fromBase64Url(stored.signature),
      new TextEncoder().encode(stored.compiled),
    )
    if (!valid) return 'invalid'
  } catch {
    // A signature that isn't base64url, or not of the key's length.
    return 'invalid'
  }
  return revokedKeys.includes(stored.kid) ? 'revoked' : 'verified'
}

/**
 * Verifies a stored composition's signature: ECDSA P-256 with SHA-256 over the
 * UTF-8 bytes of `compiled`, with the public key its `kid` names.
 */
export function verifyComposition(
  stored: StoredComposition,
  publicKeys: CompositionPublicKey[],
  revokedKeys: string[],
  subtle: SubtleCrypto | null | undefined = globalThis.crypto?.subtle,
): Promise<VerifyOutcome> {
  if (!subtle) return Promise.resolve('unsupported')
  const publicKey = publicKeys.find((key) => key.kid === stored.kid)
  // Everything the outcome depends on is in the key: the same signature beside
  // another string, or with another public key, must not take a cached result.
  const cacheKey = [
    publicKey?.spki ?? '',
    stored.signature,
    revokedKeys.includes(stored.kid) ? 'revoked' : '',
    stored.compiled,
  ].join('\n')
  let outcome = outcomes.get(cacheKey)
  if (!outcome) {
    outcome = verify(stored, publicKey, revokedKeys, subtle)
    if (outcomes.size >= MAX_CACHED) outcomes.clear()
    outcomes.set(cacheKey, outcome)
  }
  return outcome
}

/** The stored value, if it has the stored shape: an option holds anything. */
export function asStoredComposition(value: unknown): StoredComposition | null {
  if (!value || typeof value !== 'object') return null
  const { compiled, signature, kid, measured } = value as Record<
    string,
    unknown
  >
  if (
    typeof compiled !== 'string' ||
    typeof signature !== 'string' ||
    typeof kid !== 'string'
  ) {
    return null
  }
  // Read by the renderer (readMeasured), once it knows the placed keys.
  return measured === undefined
    ? { compiled, signature, kid }
    : { compiled, signature, kid, measured }
}
