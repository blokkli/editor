import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
} from 'node:crypto'
import type { KeyObject } from 'node:crypto'
import type { StoredComposition } from '../../shared/format'

/**
 * A key's id: the first 8 bytes of the SHA-256 of its public key (SPKI, DER),
 * hex. The renderer picks the public key by it, and can revoke one.
 */
export function keyIdOf(spki: Buffer): string {
  return createHash('sha256')
    .update(spki)
    .digest()
    .subarray(0, 8)
    .toString('hex')
}

const keys = new Map<string, { key: KeyObject; kid: string }>()

/** The private key of the runtime config (PKCS#8, DER, base64): P-256 only. */
function signingKey(privateKey: string): { key: KeyObject; kid: string } {
  const cached = keys.get(privateKey)
  if (cached) return cached
  const key = createPrivateKey({
    key: Buffer.from(privateKey, 'base64'),
    format: 'der',
    type: 'pkcs8',
  })
  if (
    key.asymmetricKeyType !== 'ec' ||
    key.asymmetricKeyDetails?.namedCurve !== 'prime256v1'
  ) {
    throw new Error('The composition signing key must be an ECDSA P-256 key.')
  }
  const spki = createPublicKey(key).export({ type: 'spki', format: 'der' })
  const entry = { key, kid: keyIdOf(spki) }
  keys.set(privateKey, entry)
  return entry
}

/**
 * Signs a compiled composition: ECDSA P-256 with SHA-256 over the string's
 * UTF-8 bytes, in the raw form (r‖s, IEEE P1363) that WebCrypto verifies.
 */
export function signComposition(
  compiled: string,
  privateKey: string,
): StoredComposition {
  const { key, kid } = signingKey(privateKey)
  const signature = sign('sha256', Buffer.from(compiled, 'utf8'), {
    key,
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url')
  return { compiled, signature, kid }
}
