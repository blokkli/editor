// `blokkli composition keys`: a key pair for signing compositions, as the two
// environment variables Nuxt reads. Keep the private key out of version
// control.

import { defineCommand } from 'citty'
import { createKeyPair } from '../runtime/server/compiler/sign'

/** The pair as `.env` lines. */
export function keyLines(pair: ReturnType<typeof createKeyPair>): string {
  return [
    `NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY=${pair.privateKey}`,
    `NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS=${JSON.stringify([pair.publicKey])}`,
  ].join('\n')
}

export default defineCommand({
  meta: {
    name: 'keys',
    description:
      'Make a key pair for signing compositions, as environment variables',
  },
  run() {
    process.stdout.write(`${keyLines(createKeyPair())}\n`)
  },
})
