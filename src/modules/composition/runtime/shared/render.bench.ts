// What the renderer does with a page's compositions before Vue renders them,
// on Node: from the options' strings, as GraphQL delivers them, to the checked
// tree and the CSS text. The page is the sandbox's jubilee page
// (sandbox/drupal/content/compositions/jubilee-*.composition), compiled and
// signed as the compile route does. Run with
//
//   bunx vitest bench --project unit --run src/modules/composition/runtime/shared/render.bench.ts
//
// Vue's rendering and the browser's work are measured on the page itself
// (plans/composition/implementation.md, "Rendering, measured").

import { bench, describe } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { compileComposition } from '../server/compiler'
import { createKeyPair, signComposition } from '../server/compiler/sign'
import type { CompilerContext } from '../server/compiler/types'
import { asStoredComposition } from './verify'
import type { StoredComposition } from './format'
import { readCompiled } from './convert'
import { encodeComposition } from './compact'
import { checkCss, checkTree, writeCss } from './check'
import type { CheckContext } from './check'
import Choice from '../blokkli/composition/components/Choice/definition'
import Compare from '../blokkli/composition/components/Compare/definition'
import Countdown from '../blokkli/composition/components/Countdown/definition'
import CountTo from '../blokkli/composition/components/CountTo/definition'
import Dialog from '../blokkli/composition/components/Dialog/definition'
import Icon from '../blokkli/composition/components/Icon/definition'
import Option from '../blokkli/composition/components/Option/definition'
import Pointer from '../blokkli/composition/components/Pointer/definition'
import Popover from '../blokkli/composition/components/Popover/definition'
import Range from '../blokkli/composition/components/Range/definition'
import Slide from '../blokkli/composition/components/Slide/definition'
import Slides from '../blokkli/composition/components/Slides/definition'
import Step from '../blokkli/composition/components/Step/definition'
import Steps from '../blokkli/composition/components/Steps/definition'
import Tab from '../blokkli/composition/components/Tab/definition'
import Tabs from '../blokkli/composition/components/Tabs/definition'

const components = {
  Choice,
  Compare,
  Countdown,
  CountTo,
  Dialog,
  // The sandbox's sprite names its icons.
  Icon: {
    ...Icon,
    props: {
      name: {
        type: 'enum' as const,
        values: ['chevron-down', 'clock', 'arrow-right'],
        required: true,
      },
    },
  },
  Option,
  Pointer,
  Popover,
  Range,
  Slide,
  Slides,
  Step,
  Steps,
  Tab,
  Tabs,
}

const compilerContext: CompilerContext = {
  paragraphs: {
    ParagraphImage: { bundle: 'image', rootTag: 'div' },
    ParagraphLink: { bundle: 'link', textField: 'field_title', rootTag: 'a' },
  },
  components,
  breakpoints: ['sm', 'md', 'lg'],
  // Unknown tokens only warn.
  tokens: {},
  reservedIds: ['nuxt-root', 'teleports'],
}

const checkContext: CheckContext = {
  bundles: ['image', 'link'],
  components,
  breakpoints: ['sm', 'md', 'lg'],
  reservedIds: ['nuxt-root', 'teleports'],
}

const directory = new URL(
  '../../../../../sandbox/drupal/content/compositions/',
  import.meta.url,
)
const keys = createKeyPair()

/** The page's options, as GraphQL delivers them: one string each. */
const options = readdirSync(directory)
  .filter((file) => file.startsWith('jubilee-'))
  .sort()
  .map((file) => {
    const result = compileComposition(
      readFileSync(new URL(file, directory), 'utf8'),
      compilerContext,
    )
    if (!result.success)
      throw new Error(`${file}: ${JSON.stringify(result.errors)}`)
    return JSON.stringify(
      signComposition(
        JSON.stringify(encodeComposition(result.compiled)),
        keys.privateKey,
      ),
    )
  })

const stored = options.map(
  (option) => asStoredComposition(JSON.parse(option)) as StoredComposition,
)
const compiled = stored.map((value) => {
  const read = readCompiled(value.compiled)
  if (!read || read === 'newer') throw new Error('Unreadable.')
  return read
})

const subtle = webcrypto.subtle
const publicKey = await subtle.importKey(
  'spki',
  Buffer.from(keys.publicKey.spki, 'base64'),
  { name: 'ECDSA', namedCurve: 'P-256' },
  false,
  ['verify'],
)

/** As verify() does on a cache miss: what a fresh page view pays. */
async function verifyAll() {
  for (const value of stored) {
    await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      Buffer.from(value.signature, 'base64url'),
      new TextEncoder().encode(value.compiled),
    )
  }
}

function checkAll() {
  for (const value of compiled) {
    checkTree(value.tree, checkContext)
    writeCss(checkCss(value.css), { scope: value.scope })
  }
}

describe(`the jubilee page (${options.length} compositions)`, () => {
  bench('JSON.parse of the options', () => {
    for (const option of options) asStoredComposition(JSON.parse(option))
  })

  bench('readCompiled: parse and decode', () => {
    for (const value of stored) readCompiled(value.compiled)
  })

  bench('verify the signatures (WebCrypto, uncached)', verifyAll)

  bench('checkTree', () => {
    for (const value of compiled) checkTree(value.tree, checkContext)
  })

  bench('checkCss and writeCss', () => {
    for (const value of compiled) {
      writeCss(checkCss(value.css), { scope: value.scope })
    }
  })

  bench('all of it', async () => {
    for (const option of options) {
      const value = asStoredComposition(JSON.parse(option)) as StoredComposition
      readCompiled(value.compiled)
    }
    await verifyAll()
    checkAll()
  })
})
