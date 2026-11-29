import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { generateKeyPairSync } from 'node:crypto'
import { compileComposition } from '../server/compiler'
import { signComposition, keyIdOf } from '../server/compiler/sign'
import type { CompilerContext } from '../server/compiler/types'
import { verifyComposition, asStoredComposition } from './verify'
import type { CompositionPublicKey } from './verify'
import { readCompiled } from './convert'
import { checkCss, checkTree, writeCss } from './check'
import type { CheckContext } from './check'
import { computePlacement } from './placement'
import { moduleCss } from './styles'
import postcss from 'postcss'
import type { Rule } from 'postcss'
import type {
  CompiledComposition,
  CompositionComponentNode,
  CompositionNode,
  StoredComposition,
} from './format'
import Tabs from '../blokkli/composition/components/Tabs/definition'
import Tab from '../blokkli/composition/components/Tab/definition'
import CountTo from '../blokkli/composition/components/CountTo/definition'
import Steps from '../blokkli/composition/components/Steps/definition'
import Step from '../blokkli/composition/components/Step/definition'
import Dialog from '../blokkli/composition/components/Dialog/definition'
import Countdown from '../blokkli/composition/components/Countdown/definition'
import { DEFAULT_CONTROL_STYLES, controlCss } from './controls'
import { countInside } from './inside'

const components = { Tabs, Tab, CountTo, Steps, Step, Dialog, Countdown }

const compilerContext: CompilerContext = {
  paragraphs: {
    ParagraphImage: { bundle: 'image', rootTag: 'div' },
    ParagraphLink: { bundle: 'link', textField: 'field_title', rootTag: 'a' },
  },
  components,
  breakpoints: ['sm', 'md', 'lg'],
  tokens: {},
  reservedIds: ['nuxt-root', 'teleports'],
}

const checkContext: CheckContext = {
  bundles: ['image', 'link'],
  components,
  breakpoints: ['sm', 'md', 'lg'],
  reservedIds: ['nuxt-root', 'teleports'],
}

const fixture = (name: string) =>
  readFileSync(
    new URL(
      `../server/compiler/__fixtures__/${name}.composition`,
      import.meta.url,
    ),
    'utf8',
  )

function compile(source: string): CompiledComposition {
  const result = compileComposition(source, compilerContext)
  if (!result.success) throw new Error(JSON.stringify(result.errors))
  return result.compiled
}

/** A key pair, as the key script makes it. */
function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  })
  const spki = publicKey.export({ type: 'spki', format: 'der' })
  return {
    privateKey: privateKey
      .export({ type: 'pkcs8', format: 'der' })
      .toString('base64'),
    publicKey: {
      kid: keyIdOf(spki),
      spki: spki.toString('base64'),
    } satisfies CompositionPublicKey,
  }
}

describe('verifyComposition', () => {
  const keys = keyPair()
  const stored = signComposition(
    JSON.stringify(compile('<p class="a">Hello</p>')),
    keys.privateKey,
  )

  it('verifies what the compiler signed', async () => {
    expect(await verifyComposition(stored, [keys.publicKey], [])).toBe(
      'verified',
    )
  })

  it("doesn't verify a changed byte, another key or another signature", async () => {
    const other = keyPair()
    const changed = {
      ...stored,
      compiled: stored.compiled.replace('Hello', 'Hallo'),
    }
    expect(await verifyComposition(changed, [keys.publicKey], [])).toBe(
      'invalid',
    )
    expect(await verifyComposition(stored, [other.publicKey], [])).toBe(
      'invalid',
    )
    const resigned = signComposition(stored.compiled, other.privateKey)
    expect(
      await verifyComposition(
        { ...stored, signature: resigned.signature },
        [keys.publicKey],
        [],
      ),
    ).toBe('invalid')
  })

  it('renders a revoked key as revoked', async () => {
    expect(
      await verifyComposition(stored, [keys.publicKey], [keys.publicKey.kid]),
    ).toBe('revoked')
  })

  it("can't verify without crypto.subtle", async () => {
    expect(await verifyComposition(stored, [keys.publicKey], [], null)).toBe(
      'unsupported',
    )
  })

  it('takes only the stored shape', () => {
    expect(
      asStoredComposition({ compiled: 'x', signature: 'y', kid: 'z' }),
    ).toEqual({
      compiled: 'x',
      signature: 'y',
      kid: 'z',
    })
    expect(asStoredComposition({ version: 2, source: '<p />' })).toBeNull()
    expect(asStoredComposition(null)).toBeNull()
  })
})

describe('readCompiled', () => {
  it('reads the current version, and knows a newer one', () => {
    const compiled = compile('<p>x</p>')
    expect(readCompiled(JSON.stringify(compiled))).toEqual(compiled)
    expect(readCompiled(JSON.stringify({ ...compiled, version: 99 }))).toBe(
      'newer',
    )
    expect(readCompiled('{')).toBeNull()
    expect(readCompiled(JSON.stringify({ version: 1 }))).toBeNull()
  })
})

describe('checkTree', () => {
  it('drops exactly what was tampered with', () => {
    const tree = checkTree(
      [
        {
          kind: 'element',
          tag: 'script',
          children: [{ kind: 'text', text: 'alert(1)' }],
        },
        {
          kind: 'element',
          tag: 'a',
          attrs: { href: 'javascript:alert(1)', onclick: 'x()', title: 'Ok' },
          class: 'ok md:w-1/2',
          id: 'bk-toolbar',
          style: [
            ['--i', '1'],
            ['color', 'red; position: fixed'],
            ['background', 'url(/user/logout)'],
          ],
          children: [{ kind: 'text', text: 'Link' }],
        },
        {
          kind: 'element',
          tag: 'a',
          attrs: { href: '#programm' },
          children: [],
        },
        {
          kind: 'child',
          key: 'hero',
          bundle: 'image',
          imageStyle: { ratio: '4/3', width: { md: '50%', xl: '10%' } },
        },
        { kind: 'child', key: 'x', bundle: 'script' },
        { kind: 'component', name: 'Slides', props: {}, slots: {} },
        { kind: 'whatever' },
      ],
      checkContext,
    )
    expect(tree).toEqual([
      {
        kind: 'element',
        tag: 'a',
        attrs: { title: 'Ok' },
        class: 'ok',
        style: [['--i', '1']],
        children: [{ kind: 'text', text: 'Link' }],
      },
      { kind: 'element', tag: 'a', attrs: { href: '#programm' }, children: [] },
      {
        kind: 'child',
        key: 'hero',
        bundle: 'image',
        imageStyle: { ratio: '4/3', width: { md: '50%' } },
      },
    ])
  })

  it("drops a component whose required prop doesn't pass", () => {
    // An enum's value the definition no longer has (an icon gone from the
    // sprite) fails the same way.
    const countTo = (to: unknown) => ({
      kind: 'component',
      name: 'CountTo',
      props: { to },
      slots: {},
    })
    expect(checkTree([countTo('many'), countTo(850)], checkContext)).toEqual([
      countTo(850),
    ])
  })

  it('keeps a date and time as written, and drops a Countdown without one', () => {
    const countdown = (to: unknown) => ({
      kind: 'component',
      name: 'Countdown',
      props: { to },
      slots: {},
    })
    expect(
      checkTree(
        [
          countdown('2027-06-11T10:00'),
          countdown('2027-06-11T08:00Z'),
          countdown('2027-02-29'),
          countdown('soon'),
          countdown(20270611),
        ],
        checkContext,
      ),
    ).toEqual([countdown('2027-06-11T10:00'), countdown('2027-06-11T08:00Z')])
  })

  it('leaves out a slot whose prop is missing: #close needs unstyled', () => {
    const dialog = (props: Record<string, unknown>) => ({
      kind: 'component',
      name: 'Dialog',
      props: { label: 'Open', ...props },
      slots: {
        default: [{ kind: 'text', text: 'Body' }],
        close: [{ kind: 'text', text: 'x' }],
      },
    })
    const slotsOf = (props: Record<string, unknown>) =>
      Object.keys(
        (checkTree([dialog(props)], checkContext)[0] as { slots: object })
          .slots,
      )
    expect(slotsOf({})).toEqual(['default'])
    expect(slotsOf({ unstyled: 'yes' })).toEqual(['default'])
    expect(slotsOf({ unstyled: true })).toEqual(['default', 'close'])
  })
})

describe('checkCss and writeCss', () => {
  const scope = 'c1x9z'
  const p = `[data-bkc="${scope}"]`

  it('drops what leaves the composition or loads something', () => {
    const css = checkCss(
      [
        {
          type: 'rule',
          selector: `${p} .a`,
          declarations: [
            ['color', 'red'],
            ['background', 'url(/x)'],
            ['top', '0;}body{color:red'],
          ],
        },
        { type: 'rule', selector: 'body', declarations: [['color', 'red']] },
        {
          type: 'rule',
          selector: `${p} .a, body`,
          declarations: [['color', 'red']],
        },
        {
          type: 'rule',
          selector: `${p} ~ .a`,
          declarations: [['color', 'red']],
        },
        {
          type: 'rule',
          selector: `${p} .a:is(.b, .c)`,
          declarations: [['color', 'blue']],
        },
        { type: 'at', name: 'import', params: '"x.css"', children: [] },
        {
          type: 'at',
          name: 'media',
          params: '(min-width: 1px) and (background: url(x))',
          children: [],
        },
        {
          type: 'at',
          name: 'keyframes',
          params: `rise-${scope}`,
          children: [
            {
              type: 'rule',
              selector: 'from',
              declarations: [['opacity', '0']],
            },
            {
              type: 'rule',
              selector: `${p} .a`,
              declarations: [['opacity', '0']],
            },
          ],
        },
      ],
      scope,
    )
    expect(css).toEqual([
      { type: 'rule', selector: `${p} .a`, declarations: [['color', 'red']] },
      {
        type: 'rule',
        selector: `${p} .a:is(.b, .c)`,
        declarations: [['color', 'blue']],
      },
      {
        type: 'at',
        name: 'keyframes',
        params: `rise-${scope}`,
        children: [
          { type: 'rule', selector: 'from', declarations: [['opacity', '0']] },
        ],
      },
    ])
  })

  it('writes the CSS, without the timelines while editing', () => {
    const css = checkCss(
      [
        {
          type: 'at',
          name: 'supports',
          params: '(animation-timeline: view())',
          children: [
            {
              type: 'rule',
              selector: `${p} .moment`,
              declarations: [
                ['animation', `rise-${scope} linear both`],
                ['animation-timeline', 'view()'],
                ['animation-range', 'entry 0% cover 30%'],
              ],
            },
          ],
        },
      ],
      scope,
    )
    expect(writeCss(css)).toBe(
      `@supports (animation-timeline: view()) { ${p} .moment { animation: rise-${scope} linear both; animation-timeline: view(); animation-range: entry 0% cover 30%; } }`,
    )
    expect(writeCss(css, { editing: true })).toBe(
      `@supports (animation-timeline: view()) { ${p} .moment { animation: rise-${scope} linear both; } }`,
    )
  })
})

describe('the round trip', () => {
  it.each(['hero', 'programme', 'mitmachen', 'chronik'])(
    '%s comes through the renderer unchanged',
    async (name) => {
      const keys = keyPair()
      const compiled = compile(fixture(name))
      const stored: StoredComposition = signComposition(
        JSON.stringify(compiled),
        keys.privateKey,
      )
      expect(await verifyComposition(stored, [keys.publicKey], [])).toBe(
        'verified',
      )
      const read = readCompiled(stored.compiled) as CompiledComposition
      expect(checkTree(read.tree, checkContext)).toEqual(compiled.tree)
      expect(checkCss(read.css, read.scope)).toEqual(compiled.css)
    },
  )
})

describe('computePlacement', () => {
  // The sandbox's layout: 75rem at most, less gutters of 16, 32 and 48 px.
  const layout = {
    maxWidth: 1200,
    inset: [
      { from: 0, inset: 32 },
      { from: 768, inset: 64 },
      { from: 1024, inset: 96 },
    ],
  }
  const breakpoints = {
    sm: { label: 'S', minWidth: '30rem' },
    md: { label: 'M', minWidth: '48rem' },
    lg: { label: 'L', minWidth: '64rem' },
  }

  it('gives a share per breakpoint in window widths', () => {
    const placement = computePlacement(
      { width: { base: '100%', md: '50%' }, ratio: '4/3' },
      layout,
      breakpoints,
    )
    expect(placement.sizes).toBe(
      '(min-width: 1296px) 600px, (min-width: 1024px) calc(50vw - 48px), (min-width: 832px) calc(50vw - 32px), (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)',
    )
    expect(placement.maxWidth).toBe(768)
    expect(placement.ratio).toBe(1.3333)
    expect(placement.priority).toBe(false)
  })

  it('takes a fixed length', () => {
    const placement = computePlacement({ width: '20rem' }, layout, breakpoints)
    expect(placement.sizes).toBe('320px')
    expect(placement.maxWidth).toBe(320)
    expect(placement.ratio).toBeUndefined()
  })
})

describe('moduleCss', () => {
  const rules: Rule[] = []
  postcss.parse(moduleCss(['--x: 1'])).walkRules((rule) => {
    rules.push(rule)
  })
  const mechanics = rules.filter((rule) => rule.selector.startsWith(':where('))

  it("puts the mechanics' rules at zero specificity", () => {
    // The wrapper's own rules, and the reduced motion, aside.
    expect(mechanics.length).toBe(rules.length - 2)
  })

  it('keeps a closed dialog or popover hidden, whatever display the agent sets', () => {
    const closed = mechanics.filter((rule) =>
      rule.nodes.some(
        (d) => d.type === 'decl' && d.prop === 'display' && d.important,
      ),
    )
    expect(closed.map((rule) => rule.selector)).toEqual([
      expect.stringContaining(
        "[data-part='dialog']:not([data-bkc-child] *):not([open])",
      ),
      expect.stringContaining(
        "[data-part='popover']:not([data-bkc-child] *)[data-state='closed']:not(:popover-open)",
      ),
    ])
  })
})

describe("the site's controls", () => {
  it("puts blökkli's look at zero specificity, a pseudo-element after it", () => {
    for (const css of Object.values(DEFAULT_CONTROL_STYLES)) {
      postcss.parse(css).walkRules((rule) => {
        for (const selector of rule.selectors) {
          expect(selector).toMatch(/^:where\(.*\)(::[a-z-]+)?$/)
        }
      })
    }
  })

  it("takes a project's look of a mechanic in place of blökkli's", () => {
    const css = controlCss({ Slides: '/* the site */' })
    expect(css).toContain('/* the site */')
    expect(css).not.toContain(DEFAULT_CONTROL_STYLES.Slides)
    expect(css).toContain(DEFAULT_CONTROL_STYLES.Dialog)
  })
})

describe('countInside', () => {
  /** The components of a tree with a tag, in document order. */
  function find(nodes: CompositionNode[], name: string) {
    const found: CompositionComponentNode[] = []
    const walk = (list: CompositionNode[]) => {
      for (const node of list) {
        if (node.kind === 'element') walk(node.children)
        if (node.kind !== 'component') continue
        if (node.name === name) found.push(node)
        Object.values(node.slots).forEach(walk)
      }
    }
    walk(nodes)
    return found
  }

  /** Each step's text and its index. */
  function stepsOf(container: CompositionComponentNode) {
    const { indices, count } = countInside(container, components)
    const texts = [...indices].map(([node, index]) => [
      JSON.stringify(node.slots.default).match(/"text":"(\w+)"/)?.[1],
      index,
    ])
    return { texts, count }
  }

  it('counts the steps in document order, across wrappers and a tab', () => {
    const { tree } = compile(
      '<Steps><div><ol><li><Step>a</Step></li><li><Step>b</Step></li></ol></div><Tabs><Tab value="t" label="T"><Step>c</Step></Tab></Tabs></Steps>',
    )
    expect(stepsOf(find(tree, 'Steps')[0]!)).toEqual({
      texts: [
        ['a', 0],
        ['b', 1],
        ['c', 2],
      ],
      count: 3,
    })
  })

  it('leaves the steps of a nested Steps to it', () => {
    const { tree } = compile(
      '<Steps><Step>a</Step><Steps><Step>b</Step><Step>c</Step></Steps><Step>d</Step></Steps>',
    )
    const [outer, inner] = find(tree, 'Steps')
    expect(stepsOf(outer!)).toEqual({
      texts: [
        ['a', 0],
        ['d', 1],
      ],
      count: 2,
    })
    expect(stepsOf(inner!)).toEqual({
      texts: [
        ['b', 0],
        ['c', 1],
      ],
      count: 2,
    })
  })
})
