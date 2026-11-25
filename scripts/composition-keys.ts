// A key pair for signing compositions (ECDSA P-256), as the two environment
// variables Nuxt reads: the private key for the compile route, the public one
// for the renderer's list. Keep the private key out of version control.
//
//   bun run composition:keys

import { generateKeyPairSync } from 'node:crypto'
import { keyIdOf } from '../src/modules/composition/runtime/server/compiler/sign'

const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
})
const pkcs8 = privateKey.export({ type: 'pkcs8', format: 'der' })
const spki = publicKey.export({ type: 'spki', format: 'der' })

console.log(`NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY=${pkcs8.toString('base64')}`)
console.log(
  `NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS=${JSON.stringify([
    { kid: keyIdOf(spki), spki: spki.toString('base64') },
  ])}`,
)
