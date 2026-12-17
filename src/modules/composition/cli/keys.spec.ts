import { describe, expect, it } from 'vitest'
import { createKeyPair, signComposition } from '../runtime/server/compiler/sign'
import { verifyComposition } from '../runtime/shared/verify'
import type { CompositionPublicKey } from '../runtime/shared/verify'
import { keyLines } from './keys'

describe('composition keys', () => {
  it('prints a pair that signs and verifies, as the environment reads it', async () => {
    const lines = keyLines(createKeyPair()).split('\n')
    const env = Object.fromEntries(
      lines.map((line) => {
        const at = line.indexOf('=')
        return [line.slice(0, at), line.slice(at + 1)]
      }),
    )
    const privateKey = env.NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY!
    const publicKeys = JSON.parse(
      env.NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS!,
    ) as CompositionPublicKey[]
    expect(Object.keys(env)).toHaveLength(2)
    expect(publicKeys).toHaveLength(1)

    const stored = signComposition('{"version":1}', privateKey)
    expect(stored.kid).toBe(publicKeys[0]!.kid)
    expect(await verifyComposition(stored, publicKeys, [])).toBe('verified')
  })
})
