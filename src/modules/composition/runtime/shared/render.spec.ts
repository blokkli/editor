import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { compileComposition } from '../server/compiler'
import { createKeyPair, signComposition } from '../server/compiler/sign'
import type { CompilerContext } from '../server/compiler/types'
import { verifyComposition, asStoredComposition } from './verify'
import { readCompiled } from './convert'
import { encodeComposition, splitDeclarations } from './compact'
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

/** A key pair, as `blokkli composition keys` makes it. */
const keyPair = createKeyPair

describe('verifyComposition', () => {
  const keys = keyPair()
  const stored = signComposition(
    JSON.stringify(encodeComposition(compile('<p class="a">Hello</p>'))),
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
  it('decodes the current version, and knows a newer one', () => {
    const compiled = compile('<p class="a" style="color: red">x</p>')
    const encoded = encodeComposition(compiled)
    expect(readCompiled(JSON.stringify(encoded))).toEqual(compiled)
    expect(readCompiled(JSON.stringify({ ...encoded, version: 99 }))).toBe(
      'newer',
    )
    expect(readCompiled('{')).toBeNull()
    expect(readCompiled(JSON.stringify({ version: 1 }))).toBeNull()
  })

  it("refuses a scope the compiler doesn't write, and the old shape", () => {
    const compiled = compile('<p>x</p>')
    const encoded = encodeComposition(compiled)
    // The renderer builds the selectors' prefix from it.
    for (const scope of ['x"] body, [a="', 'C1X9Z', 'c123456789', '']) {
      expect(readCompiled(JSON.stringify({ ...encoded, scope }))).toBeNull()
    }
    expect(readCompiled(JSON.stringify(compiled))).toBeNull()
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

  it('drops what could leave the composition or load something', () => {
    const css = checkCss([
      {
        type: 'rule',
        selector: '.a',
        declarations: [
          ['color', 'red'],
          ['background', 'url(/x)'],
          ['top', '0;}body{color:red'],
          ['font-family', '"open'],
          ['width', 'calc(1px'],
          ['height', '1px /* x'],
        ],
      },
      // Every part follows the prefix: this one matches nothing.
      { type: 'rule', selector: 'body', declarations: [['color', 'red']] },
      { type: 'rule', selector: '.a, body', declarations: [['color', 'red']] },
      { type: 'rule', selector: '~ .a', declarations: [['color', 'red']] },
      { type: 'rule', selector: '.a, > .b', declarations: [['color', 'red']] },
      { type: 'rule', selector: '.a}body{', declarations: [['color', 'red']] },
      {
        type: 'rule',
        selector: ".a[title='x]",
        declarations: [['color', 'red']],
      },
      { type: 'rule', selector: '.a /* x', declarations: [['color', 'red']] },
      { type: 'rule', selector: '', declarations: [['color', 'red']] },
      {
        type: 'rule',
        selector: '.a:is(.b, .c)',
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
          { type: 'rule', selector: '.a', declarations: [['opacity', '0']] },
        ],
      },
    ])
    expect(css).toEqual([
      { type: 'rule', selector: '.a', declarations: [['color', 'red']] },
      { type: 'rule', selector: 'body', declarations: [['color', 'red']] },
      { type: 'rule', selector: '.a, body', declarations: [['color', 'red']] },
      {
        type: 'rule',
        selector: '.a:is(.b, .c)',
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

  it('writes each part after the prefix, the frames as they are', () => {
    const css = checkCss([
      {
        type: 'rule',
        selector: '.a, .b:has(> .c)',
        declarations: [['color', 'red']],
      },
      {
        type: 'at',
        name: 'keyframes',
        params: `rise-${scope}`,
        children: [
          {
            type: 'rule',
            selector: 'from, 50%',
            declarations: [['opacity', '0']],
          },
        ],
      },
    ])
    expect(writeCss(css, { scope })).toBe(
      `${p} .a, ${p} .b:has(> .c) { color: red; }\n@keyframes rise-${scope} { from, 50% { opacity: 0; } }`,
    )
  })

  it('writes the CSS, without the timelines while editing', () => {
    const css = checkCss([
      {
        type: 'at',
        name: 'supports',
        params: '(animation-timeline: view())',
        children: [
          {
            type: 'rule',
            selector: '.moment',
            declarations: [
              ['animation', `rise-${scope} linear both`],
              ['animation-timeline', 'view()'],
              ['animation-range', 'entry 0% cover 30%'],
            ],
          },
        ],
      },
    ])
    expect(writeCss(css, { scope })).toBe(
      `@supports (animation-timeline: view()) { ${p} .moment { animation: rise-${scope} linear both; animation-timeline: view(); animation-range: entry 0% cover 30%; } }`,
    )
    expect(writeCss(css, { scope, editing: true })).toBe(
      `@supports (animation-timeline: view()) { ${p} .moment { animation: rise-${scope} linear both; } }`,
    )
  })

  it("writes an @editing block's rules in place while editing, and nothing of it on the page", () => {
    const rule = (selector: string, display: string) => ({
      type: 'rule',
      selector,
      declarations: [['display', display]],
    })
    const css = checkCss([
      rule('.pics', 'grid'),
      {
        type: 'at',
        name: 'editing',
        params: '',
        children: [rule('.pics', 'contents')],
      },
      // With a condition, it isn't one: dropped.
      {
        type: 'at',
        name: 'editing',
        params: '(x)',
        children: [rule('.a', 'none')],
      },
      rule('.b', 'block'),
    ])
    expect(writeCss(css, { scope })).toBe(
      `${p} .pics { display: grid; }\n${p} .b { display: block; }`,
    )
    expect(writeCss(css, { scope, editing: true })).toBe(
      `${p} .pics { display: grid; }\n${p} .pics { display: contents; }\n${p} .b { display: block; }`,
    )
  })
})

describe('the compact form', () => {
  it('splits declarations at their own semicolons and first colons', () => {
    expect(
      splitDeclarations(
        'color:red;--x:;--grid:a: b;font-family:"A, B";width:calc(1px + 2px) !important;background:var(--x, rgb(0 0 0 / 0.5))',
      ),
    ).toEqual([
      ['color', 'red'],
      ['--x', ''],
      ['--grid', 'a: b'],
      ['font-family', '"A, B"'],
      ['width', 'calc(1px + 2px) !important'],
      ['background', 'var(--x, rgb(0 0 0 / 0.5))'],
    ])
    expect(splitDeclarations('')).toEqual([])
  })

  it('keeps no key that the position says', () => {
    const encoded = encodeComposition(
      compile(
        '<section class="a"><p>Hi</p><ParagraphImage key="hero" class="b" /><Tabs default="x"><Tab value="x" label="X">x</Tab></Tabs></section>',
      ),
    )
    const s = encoded.scope
    expect(encoded.tree).toEqual([
      [
        'section',
        { class: `a-${s}` },
        ['p', 'Hi'],
        ['#hero', 'image', { class: `b-${s}` }],
        [
          '@Tabs',
          { default: 'x' },
          {
            default: [['@Tab', { value: 'x', label: 'X' }, { default: ['x'] }]],
          },
        ],
      ],
    ])
  })
})

describe('the round trip', () => {
  it.each(['hero', 'programme', 'mitmachen', 'chronik'])(
    '%s comes through the renderer unchanged',
    async (name) => {
      const keys = keyPair()
      const compiled = compile(fixture(name))
      const stored: StoredComposition = signComposition(
        JSON.stringify(encodeComposition(compiled)),
        keys.privateKey,
      )
      expect(await verifyComposition(stored, [keys.publicKey], [])).toBe(
        'verified',
      )
      const read = readCompiled(stored.compiled) as CompiledComposition
      expect(read).toEqual(compiled)
      expect(checkTree(read.tree, checkContext)).toEqual(compiled.tree)
      expect(checkCss(read.css)).toEqual(compiled.css)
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
