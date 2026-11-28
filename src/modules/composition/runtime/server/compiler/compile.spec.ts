import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { generateKeyPairSync, webcrypto } from 'node:crypto'
import { compileComposition } from './index'
import { signComposition } from './sign'
import type { CompilerContext } from './types'
import type { CompiledComposition } from '../../shared/format'
import Tabs from '../../blokkli/composition/components/Tabs/definition'
import Tab from '../../blokkli/composition/components/Tab/definition'
import CountTo from '../../blokkli/composition/components/CountTo/definition'
import Slides from '../../blokkli/composition/components/Slides/definition'
import Slide from '../../blokkli/composition/components/Slide/definition'
import Dialog from '../../blokkli/composition/components/Dialog/definition'
import Popover from '../../blokkli/composition/components/Popover/definition'
import Steps from '../../blokkli/composition/components/Steps/definition'
import Step from '../../blokkli/composition/components/Step/definition'
import Pointer from '../../blokkli/composition/components/Pointer/definition'
import Range from '../../blokkli/composition/components/Range/definition'

const context: CompilerContext = {
  paragraphs: {
    ParagraphImage: { bundle: 'image', rootTag: 'div' },
    ParagraphLink: { bundle: 'link', textField: 'field_title', rootTag: 'a' },
  },
  components: {
    // A project's primitive, as the sandbox's <Icon>.
    Icon: {
      props: {
        name: {
          type: 'enum',
          values: ['check', 'arrow-right'],
          required: true,
        },
      },
      root: 'svg',
    },
    Tabs,
    Tab,
    CountTo,
    Slides,
    Slide,
    Dialog,
    Popover,
    Steps,
    Step,
    Pointer,
    Range,
  },
  breakpoints: ['sm', 'md', 'lg'],
  tokens: {
    color: {
      label: 'Colours',
      kind: 'color',
      property: '--color-{name}',
      tokens: {
        primary: { value: 'primary', cssValue: '#a3212b' },
        ink: { value: 'ink', cssValue: '#1e1c1b' },
      },
    },
    space: {
      label: 'Spacing',
      kind: 'space',
      property: '--space-{name}',
      tokens: {
        md: { value: '8', cssValue: '2rem' },
        lg: { value: '12', cssValue: '3rem' },
        grid: { value: 'grid', cssValue: { min: '1rem', max: '2rem' } },
      },
    },
    text: {
      label: 'Text sizes',
      kind: 'text',
      property: '--text-{name}',
      tokens: {
        h2: {
          value: 'h2',
          cssValue: { min: '1.625rem', max: '2rem' },
          properties: { 'line-height': '1.2' },
        },
        h3: { value: 'h3', cssValue: { min: '1.1875rem', max: '1.3125rem' } },
      },
    },
  },
  reservedIds: ['nuxt-root', 'teleports'],
}

const fixture = (name: string) =>
  readFileSync(
    new URL(`./__fixtures__/${name}.composition`, import.meta.url),
    'utf8',
  )

function compile(source: string) {
  return compileComposition(source, context)
}

function compiled(source: string): CompiledComposition {
  const result = compile(source)
  if (!result.success) {
    throw new Error(JSON.stringify(result.errors, null, 2))
  }
  return result.compiled
}

function errorsOf(source: string) {
  const result = compile(source)
  return result.success ? [] : result.errors
}

describe('the model tests', () => {
  it.each(['hero', 'programme', 'mitmachen', 'chronik'])(
    '%s compiles without errors',
    (name) => {
      expect(errorsOf(fixture(name))).toEqual([])
    },
  )
})

describe('refusals', () => {
  // Each source is refused with a message that contains the text, on the line.
  it.each([
    ['<div v-for="i in 3" />', 'v-for', 1],
    ['<div v-if="x" />', 'v-if', 1],
    ['<div v-show="x" />', 'v-show', 1],
    ['<p>\n<div @click="x" />\n</p>', 'Event handlers', 2],
    ['<div v-html="x" />', 'v-html', 1],
    ['<div v-bind="obj" />', 'v-bind="…"', 1],
    ['<div :[name]="x" />', 'dynamic names', 1],
    ['<div :class="{ big: true }" />', ':class', 1],
    ['<div :title="i * 2" />', 'Only literal values', 1],
    ['<script>\nconst a = 1\n</script>', '<script> isn', 1],
    [
      '<script setup>\nconst a = fetch("/")\n</script>',
      'Only literal values',
      2,
    ],
    ['<script setup>\nlet a = 1\n</script>', 'only declare constants', 2],
    ['<script setup lang="ts">\nconst a = 1\n</script>', 'no lang', 1],
    [
      '<script setup>\nconst a = { __proto__: 1 }\n</script>',
      'Not a valid key',
      2,
    ],
    ['<button>Go</button>', 'a button is a <ParagraphLink>', 1],
    ['<img src="x.png">', 'image paragraphs', 1],
    ['<a href="https://example.com">x</a>', 'only for anchors', 1],
    ['<a href="javascript:alert(1)">x</a>', 'only for anchors', 1],
    ['<a href="#ok" target="_blank">x</a>', 'no target', 1],
    ['<div onclick="x()" />', 'doesn\'t take "onclick"', 1],
    ['<div id="bk-toolbar" />', 'taken by the site', 1],
    ['<div id="nuxt-root" />', 'taken by the site', 1],
    ['<div id="v-0" />', 'taken by the site', 1],
    ['<div id="a" /><p id="a" />', 'used twice', 1],
    ['<div class="md:w-1/2" />', 'class name', 1],
    ['<ParagraphImage media="1" />', 'needs a key', 1],
    [
      '<ParagraphImage key="a" media="1" /><ParagraphImage key="a" media="2" />',
      'used twice',
      1,
    ],
    ['<ParagraphImage key="a">Text</ParagraphImage>', 'takes no content', 1],
    [
      '<ParagraphLink key="a" link="x"><b>x</b></ParagraphLink>',
      'plain text',
      1,
    ],
    ['<ParagraphImage key="a" :image-style="{ ratio: 3 }" />', 'ratio', 1],
    [
      '<ParagraphImage key="a" :image-style="{ width: { xl: \'50%\' } }" />',
      'breakpoints are',
      1,
    ],
    ['<ParagraphVideo key="a" />', "isn't a paragraph type", 1],
    ['<Marquee />', "isn't a component", 1],
    ['<Icon name="nope" />', 'one of check', 1],
    ['<Icon />', 'needs name', 1],
    ['<Icon name="check">x</Icon>', 'takes nothing between its tags', 1],
    ['<Tab value="a" label="A" />', 'only goes directly inside <Tabs>', 1],
    ['<Tabs><div /></Tabs>', 'takes only <Tab>', 1],
    ['<Tabs><Tab value="a" /></Tabs>', 'needs a label', 1],
    [
      '<Tabs><Tab value="a" label="A"><template #trigger>x</template></Tab></Tabs>',
      'not both',
      1,
    ],
    [
      '<Tabs><Tab value="a"><template #trigger><div>x</div></template></Tab></Tabs>',
      'in a trigger',
      1,
    ],
    [
      '<Tabs><Tab value="a"><template #trigger><ParagraphLink key="l" link="x">y</ParagraphLink></template></Tab></Tabs>',
      'in a trigger',
      1,
    ],
    [
      '<Slides><template #prev><div>x</div></template><Slide label="A">a</Slide></Slides>',
      'in a trigger',
      1,
    ],
    ['<Dialog>x</Dialog>', 'needs a label, or a <template #trigger>', 1],
    [
      '<Dialog label="Open"><template #trigger>Open</template>x</Dialog>',
      'not both',
      1,
    ],
    [
      '<Dialog label="Open"><template #close><div>x</div></template>y</Dialog>',
      'in a trigger',
      1,
    ],
    [
      '<Tabs><Tab value="a"><template #trigger><Popover label="b">c</Popover></template></Tab></Tabs>',
      'in a trigger',
      1,
    ],
    ['<dialog open>x</dialog>', 'a dialog is <Dialog>', 1],
    ['<input type="range">', 'a slider is <Range>', 1],
    ['<div v-model="x" />', 'a slider is <Range>', 1],
    ['<div>\n<Step>a</Step>\n</div>', 'only goes inside <Steps>', 2],
    ['<Steps>\n<p>a</p>\n</Steps>', 'needs at least one <Step>', 1],
    [
      '<Steps><Step>a\n<Step>b</Step></Step></Steps>',
      "doesn't go inside another <Step>",
      2,
    ],
    [
      '<Tabs><Tab value="a"><template #trigger><Steps><Step>b</Step></Steps></template>c</Tab></Tabs>',
      'in a trigger',
      1,
    ],
    [
      '<Tabs><Tab value="a"><template #trigger><Pointer>b</Pointer></template>c</Tab></Tabs>',
      'in a trigger',
      1,
    ],
    [
      '<Tabs><Tab value="a"><template #trigger><Range label="b">c</Range></template>d</Tab></Tabs>',
      'in a trigger',
      1,
    ],
    ['<Range>\n<p>a</p>\n</Range>', 'needs label', 1],
    ['<Range label="a" min="low" />', 'a number', 1],
    ['<Steps offset="2"><Step>a</Step></Steps>', 'between 0 and 1', 1],
    ['<div popover>x</div>', 'a popover is <Popover>', 1],
    ['<span popovertarget="x">y</span>', 'a popover is <Popover>', 1],
    ['<CountTo to="many" />', 'a number', 1],
    ['<CountTo to="1" duration="2" />', 'a CSS time', 1],
    ['<div><template #x>y</template></div>', '<template> only wraps a slot', 1],
    ['<div><style>.a {}</style></div>', 'only goes at the top level', 1],
    ['<div style="background: url(/user/logout)" />', 'url()', 1],
    ['<style>\n.a { background: url(/x) }\n</style>', 'url()', 2],
    [
      '<style>\n.a { background: -moz-element(#__nuxt) }\n</style>',
      'element()',
      2,
    ],
    [
      '<style>\n.a { background: -webkit-image-set("a" 1x) }\n</style>',
      'image-set()',
      2,
    ],
    ['<style>\n.a { color: red\\;position: fixed }\n</style>', 'CSS:', 2],
    ['<style>\n.a\\:b { color: red }\n</style>', 'no escapes', 2],
    ['<style>\n@import "x.css";\n</style>', '@import', 2],
    ['<style>\n@font-face { font-family: x }\n</style>', '@font-face', 2],
    [
      '<style>\n@media (min-width: 1px) and (background: url(x)) { .a { color: red } }\n</style>',
      'url()',
      2,
    ],
    ['<style>\n{ position: fixed }\n</style>', 'empty', 2],
    ['<style>\n~ .x { color: red }\n</style>', 'starts with a combinator', 2],
    ['<style>\n> .x { color: red }\n</style>', 'starts with a combinator', 2],
    ['<style>\n#main { color: red }\n</style>', 'no ids', 2],
    ['<style>\n.a:is(#main) { color: red }\n</style>', 'no ids', 2],
    ['<style>\n:global(body) { color: red }\n</style>', ':global', 2],
    ['<style>\n.a { .b { color: red } }\n</style>', 'no nesting', 2],
    ['<style>\n.a { content: "Hello" }\n</style>', 'content may only be', 2],
    [
      '<style>\n.a { view-transition-name: x }\n</style>',
      'view-transition-name',
      2,
    ],
    ['<style>\n.a { behavior: url(x.htc) }\n</style>', 'behavior', 2],
  ])('%s', (source, message, line) => {
    const errors = errorsOf(source)
    expect(errors.length).toBeGreaterThan(0)
    expect(errors.map((e) => e.message).join('\n')).toContain(message)
    expect(errors.some((e) => e.line === line)).toBe(true)
  })

  it('refuses a source over 128 KB', () => {
    const errors = errorsOf('<p>' + 'x'.repeat(128 * 1024) + '</p>')
    expect(errors[0]?.message).toContain('too long')
  })
})

describe('named slots of a component with children', () => {
  it('keeps the space beside an icon, and only the items between them', () => {
    const result = compiled(
      '<Slides>\n  <template #prev><Icon name="arrow-right" /> <span>Back</span></template>\n  <Slide label="A">a</Slide>\n  <Slide label="B">b</Slide>\n</Slides>',
    )
    const slides = result.tree[0] as {
      slots: Record<string, { kind: string; text?: string }[]>
    }
    expect(slides.slots.prev!.map((n) => n.kind)).toEqual([
      'component',
      'text',
      'element',
    ])
    expect(slides.slots.default!.map((n) => n.kind)).toEqual([
      'component',
      'component',
    ])
  })
})

describe('overlays', () => {
  it('takes a trigger and a close button, and stands in running text', () => {
    const result = compiled(
      '<Dialog class="lightbox">\n  <template #trigger><Icon name="check" /> Zoom</template>\n  <template #close><Icon name="arrow-right" /></template>\n  <h2>Title</h2>\n</Dialog>\n<p>The <Popover label="Sechseläuten">spring festival</Popover>.</p>',
    )
    const [dialog] = result.tree as {
      kind: string
      name: string
      slots: Record<string, { kind: string }[]>
    }[]
    expect(dialog!.name).toBe('Dialog')
    expect(Object.keys(dialog!.slots).sort()).toEqual([
      'close',
      'default',
      'trigger',
    ])
    expect(dialog!.slots.default!.map((n) => n.kind)).toContain('element')
  })
})

describe('steps, pointer and range', () => {
  it('takes steps at any depth, in a list, beside a visual', () => {
    const result = compiled(
      '<Steps class="chronik" offset="0.4">\n  <div class="pics"><Pointer><p>a</p></Pointer></div>\n  <ol>\n    <li><Step class="moment"><h3>1850</h3></Step></li>\n    <li><Step class="moment"><h3>1912</h3></Step></li>\n  </ol>\n  <Range label="Then and now" min="1850" max="2025" step="25"><p>b</p></Range>\n</Steps>',
    )
    const [steps] = result.tree as {
      name: string
      props: Record<string, unknown>
    }[]
    expect(steps!.name).toBe('Steps')
    expect(steps!.props).toEqual({ offset: 0.4 })
    expect(JSON.stringify(result.tree).match(/"name":"Step"/g)).toHaveLength(2)
  })

  it('takes a nested Steps, and a Step in a mechanic inside it', () => {
    expect(
      errorsOf(
        '<Steps><Step>a</Step><Steps><Step>b</Step></Steps><Tabs><Tab value="t" label="T"><Step>c</Step></Tab></Tabs></Steps>',
      ),
    ).toEqual([])
  })

  it('takes the icon and a counter in a trigger', () => {
    expect(
      errorsOf(
        '<Tabs><Tab value="a"><template #trigger><Icon name="check" /> <CountTo to="3" /></template>b</Tab></Tabs>',
      ),
    ).toEqual([])
  })

  it("doesn't also miss the steps when the only one is refused", () => {
    const errors = errorsOf(
      '<Steps><Tabs><Tab value="a"><template #trigger><Step>b</Step></template>c</Tab></Tabs></Steps>',
    )
    expect(errors.map((e) => e.message)).toEqual([
      expect.stringContaining('<Step> in a trigger'),
    ])
  })

  it('names only the mechanics with triggers for event handlers', () => {
    const message = errorsOf('<div @click="x" />')[0]?.message ?? ''
    expect(message).toContain('<Tabs>')
    expect(message).not.toContain('<Steps>')
    expect(errorsOf('<div v-if="x" />')[0]?.message).toContain('<Steps>')
  })
})

describe('the stored source', () => {
  const source = `<ParagraphImage key="hero" class="media" media="42" :image-style="{ ratio: '4/3' }" />
<ParagraphLink key="cta" class="cta" link="entity:node/12">Find a bathing spot</ParagraphLink>`

  it('leaves out the field values and the label, which the children carry', () => {
    const result = compile(source)
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    expect(result.compiled.source)
      .toBe(`<ParagraphImage key="hero" class="media" :image-style="{ ratio: '4/3' }" />
<ParagraphLink key="cta" class="cta"></ParagraphLink>`)
    expect(result.children).toEqual([
      { key: 'hero', bundle: 'image', fields: { media: '42' } },
      {
        key: 'cta',
        bundle: 'link',
        fields: { link: 'entity:node/12' },
        text: 'Find a bathing spot',
      },
    ])
    const scope = result.compiled.scope
    expect(result.compiled.tree.filter((n) => n.kind === 'child')).toEqual([
      {
        kind: 'child',
        key: 'hero',
        bundle: 'image',
        class: `media-${scope}`,
        imageStyle: { ratio: '4/3' },
      },
      { kind: 'child', key: 'cta', bundle: 'link', class: `cta-${scope}` },
    ])
  })

  it("gives each node's line, in document order", () => {
    const result = compile(`<div class="a">
  <p>Text <strong>bold</strong></p>
  ${source}
</div>`)
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    // div, p, strong, the image, the link.
    expect(result.lines).toEqual([1, 2, 2, 3, 4])
  })

  it('keeps the scope when only field values change', () => {
    const other = source
      .replace('media="42"', 'media="43"')
      .replace('spot<', 'place<')
    expect(compiled(other).scope).toBe(compiled(source).scope)
  })

  it('resolves constants and their members', () => {
    const tree = compiled(`<script setup>
const texts = { title: 'Hello', lead: { short: 'World' } }
</script>
<h2 :title="texts.title">{{ texts.lead.short }}</h2>`).tree
    expect(tree).toEqual([
      {
        kind: 'element',
        tag: 'h2',
        attrs: { title: 'Hello' },
        children: [{ kind: 'text', text: 'World' }],
      },
    ])
  })
})

describe('scoping and renaming', () => {
  it('prefixes every selector and renames what is global on the page', () => {
    const result =
      compiled(`<ol class="steps"><li class="step" style="anchor-name: --menu; counter-increment: step">x</li></ol>
<style>
.steps { counter-reset: step list-item }
.step::before, .step:hover { content: counter(step); animation: pop 1s both }
.tip { position-anchor: --menu; top: anchor(--menu bottom); width: var(--w) }
@keyframes pop { from { opacity: 0 } }
@container (min-width: 48rem) { .steps { display: grid } }
</style>`)
    const s = result.scope
    expect(result.css).toEqual([
      {
        type: 'rule',
        selector: `[data-bkc="${s}"] .steps-${s}`,
        declarations: [['counter-reset', `step-${s} list-item`]],
      },
      {
        type: 'rule',
        selector: `[data-bkc="${s}"] .step-${s}::before, [data-bkc="${s}"] .step-${s}:hover`,
        declarations: [
          ['content', `counter(step-${s})`],
          ['animation', `pop-${s} 1s both`],
        ],
      },
      {
        // Not in the markup (a placed paragraph's own class): as written.
        type: 'rule',
        selector: `[data-bkc="${s}"] .tip`,
        declarations: [
          ['position-anchor', `--menu-${s}`],
          ['top', `anchor(--menu-${s} bottom)`],
          ['width', 'var(--w)'],
        ],
      },
      {
        type: 'at',
        name: 'keyframes',
        params: `pop-${s}`,
        children: [
          { type: 'rule', selector: 'from', declarations: [['opacity', '0']] },
        ],
      },
      {
        type: 'at',
        name: 'container',
        params: '(min-width: 48rem)',
        children: [
          {
            type: 'rule',
            selector: `[data-bkc="${s}"] .steps-${s}`,
            declarations: [['display', 'grid']],
          },
        ],
      },
    ])
    const li = (
      result.tree[0] as { children: { class?: string; style?: unknown }[] }
    ).children[0]
    expect(li?.class).toBe(`step-${s}`)
    expect(li?.style).toEqual([
      ['anchor-name', `--menu-${s}`],
      ['counter-increment', `step-${s}`],
    ])
  })

  it('renames the classes in :has() and :not() too', () => {
    const result = compiled(
      `<div class="card"><p class="note">x</p></div>\n<style>\n.card:has(.note):not(.card-wide) { gap: 0 }\n</style>`,
    )
    const s = result.scope
    expect(result.css[0]).toMatchObject({
      selector: `[data-bkc="${s}"] .card-${s}:has(.note-${s}):not(.card-wide)`,
    })
  })
})

describe('warnings', () => {
  function warningsOf(css: string) {
    const result = compile(
      `<div class="a" />\n<style>\n.a { ${css} }\n</style>`,
    )
    return result.warnings.map((w) => w.message).join('\n')
  }

  it('names the token a colour equals', () => {
    expect(warningsOf('color: #A3212B')).toContain(
      'var(--color-primary) has this value',
    )
  })

  it('names the nearest spacing step', () => {
    expect(warningsOf('gap: 45px')).toContain(
      'the nearest step is var(--space-lg)',
    )
  })

  it('names the size a font size is within', () => {
    expect(warningsOf('font-size: 28px')).toContain('within var(--text-h2)')
  })

  it("doesn't compare a size relative to the parent's", () => {
    expect(warningsOf('font-size: 1.25em; gap: 0.5em')).toBe('')
  })

  it("doesn't warn about hairlines", () => {
    expect(warningsOf('top: -1px; border-width: 2px')).toBe('')
  })

  it("doesn't warn about tokens", () => {
    expect(
      warningsOf('color: var(--color-ink); gap: calc(var(--space-md) + 1px)'),
    ).toBe('')
  })

  it("names a token's group when a var() fits it but names none", () => {
    expect(warningsOf('color: var(--color-red)')).toContain(
      "var(--color-red) isn't one of the site's tokens. Colours: var(--color-primary), var(--color-ink).",
    )
    expect(
      warningsOf(
        '--tilt: 2deg; rotate: var(--tilt); line-height: var(--text-h2--line-height); color: var(--focus-color)',
      ),
    ).toBe('')
  })

  describe("a display on a panel's class", () => {
    function panelWarnings(css: string) {
      const result = compile(
        `<Tabs class="days"><Tab value="a" label="A" class="day">x</Tab></Tabs>\n<style>\n${css}\n</style>`,
      )
      return result.warnings.map((w) => w.message).join('\n')
    }

    it('warns: it shows the inactive panels too', () => {
      expect(panelWarnings('.days .day { display: grid }')).toContain(
        ".day is on a <Tab>'s panel",
      )
    })

    it("doesn't warn where the panels are shown anyway, or for a state or a pseudo-element", () => {
      expect(
        panelWarnings(
          [
            '@container (min-width: 48rem) { .day { display: block } }',
            ".day[data-state='active'] { display: grid }",
            '.day::before { display: block }',
            '.day { display: none }',
            '.days { display: grid }',
          ].join('\n'),
        ),
      ).toBe('')
    })
  })
})

describe('signing', () => {
  it('signs what WebCrypto verifies, and nothing else', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', {
      namedCurve: 'P-256',
    })
    const compiledString = JSON.stringify(compiled(fixture('mitmachen')))
    const stored = signComposition(
      compiledString,
      privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    )
    expect(stored.kid).toMatch(/^[0-9a-f]{16}$/)

    const key = await webcrypto.subtle.importKey(
      'spki',
      publicKey.export({ type: 'spki', format: 'der' }),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    )
    const verify = (data: string) =>
      webcrypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        Buffer.from(stored.signature, 'base64url'),
        new TextEncoder().encode(data),
      )
    expect(await verify(stored.compiled)).toBe(true)
    expect(await verify(stored.compiled.replace('card', 'cart'))).toBe(false)
  })
})
