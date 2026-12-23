import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { generateKeyPairSync, webcrypto } from 'node:crypto'
import { compileComposition } from './index'
import { signComposition } from './sign'
import type { CompilerContext } from './types'
import type { CompiledComposition } from '../../shared/format'
import { scopeOf } from '../../shared/scope'
import { nodesInOrder } from '../../shared/format'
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
import Compare from '../../blokkli/composition/components/Compare/definition'
import Countdown from '../../blokkli/composition/components/Countdown/definition'

const context: CompilerContext = {
  paragraphs: {
    ParagraphImage: { bundle: 'image', rootTag: 'div' },
    ParagraphLink: { bundle: 'link', rootTag: 'a' },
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
    Compare,
    Countdown,
  },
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

function errorsOf(
  source: string,
  components: CompilerContext['components'] = {},
) {
  const result = compileComposition(source, {
    ...context,
    components: { ...context.components, ...components },
  })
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
    ['<div id="a" /><p id="a" />', 'used twice', 1],
    ['<div class="md:w-1/2" />', 'class name', 1],
    ['<ParagraphImage class="a" />', 'needs a key', 1],
    ['<ParagraphImage key="a" /><ParagraphImage key="a" />', 'used twice', 1],
    [
      '<ParagraphImage key="a" media="1" />',
      'its values go in paragraphs, by its key',
      1,
    ],
    [
      '<ParagraphLink key="a">\nFind a spot</ParagraphLink>',
      'takes no content: its values go in paragraphs',
      1,
    ],
    ['<ParagraphVideo key="a" />', "isn't a paragraph type", 1],
    ['<Marquee />', "isn't a component", 1],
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
      '<Tabs><Tab value="a"><template #trigger><ParagraphLink key="l" /></template></Tab></Tabs>',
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
      '<style>\n@editing (min-width: 1px) { .a { color: red } }\n</style>',
      'takes no condition',
      2,
    ],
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
  const source = `<ParagraphImage key="hero" class="media" />
<ParagraphLink key="cta" class="cta" />`

  it('is the source as written, and lists the paragraphs it places', () => {
    const result = compile(source)
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    // Beside the output, not in it: the output is what pages load.
    expect(result.source).toBe(source)
    expect(result.compiled).not.toHaveProperty('source')
    expect(result.compiled.scope).toBe(scopeOf(result.source))
    expect(result.children).toEqual([
      { key: 'hero', bundle: 'image' },
      { key: 'cta', bundle: 'link' },
    ])
    const scope = result.compiled.scope
    expect(result.compiled.tree.filter((n) => n.kind === 'child')).toEqual([
      {
        kind: 'child',
        key: 'hero',
        bundle: 'image',
        class: `media-${scope}`,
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

  it('refuses half a character, which the backend could not store', () => {
    const result = compile('<p>Grüezi \uD83D</p>')
    expect(result.success).toBe(false)
  })

  it('refuses a value that the renderer could not write back', () => {
    for (const value of ['"a;b"', '"open', 'calc(1px', '1px /* note']) {
      const result = compile(
        `<p class="a">x</p>\n<style>\n.a { font-family: ${value} }\n</style>`,
      )
      expect(result.success, value).toBe(false)
    }
  })

  it('resolves constants and their members', () => {
    const tree = compiled(`<script setup>
const copy = { title: 'Hello', lead: { short: 'World' } }
</script>
<h2 :title="copy.title">{{ copy.lead.short }}</h2>`).tree
    expect(tree).toEqual([
      {
        kind: 'element',
        tag: 'h2',
        attrs: { title: 'Hello' },
        children: [{ kind: 'text', text: 'World' }],
      },
    ])
  })

  it('marks the current item of a list', () => {
    const tree = compiled(
      '<ol><li>{{ texts.then }}</li><li aria-current="step">{{ texts.now }}</li></ol>',
    ).tree
    expect(tree).toEqual([
      {
        kind: 'element',
        tag: 'ol',
        children: [
          {
            kind: 'element',
            tag: 'li',
            children: [{ kind: 'reference', key: 'then' }],
          },
          {
            kind: 'element',
            tag: 'li',
            attrs: { 'aria-current': 'step' },
            children: [{ kind: 'reference', key: 'now' }],
          },
        ],
      },
    ])
  })
})

describe('texts of the paragraph', () => {
  it('refers to them as nodes and by attribute and prop, and lists their keys', () => {
    const result = compile(`<h2 :title="texts.hint">
  {{ texts.title }}
</h2>
<Range :label="texts.year" min="1930" max="2025"><p>x</p></Range>
<Tabs><Tab value="a" :label="texts.tabA"><p>a</p></Tab></Tabs>`)
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    expect(result.texts).toEqual({
      hint: 'plain',
      title: 'plain',
      year: 'plain',
      tabA: 'plain',
    })
    const [heading, range, tabs] = result.compiled.tree.filter(
      (node) => node.kind !== 'text',
    )
    expect(heading).toEqual({
      kind: 'element',
      tag: 'h2',
      texts: { title: 'hint' },
      children: [{ kind: 'reference', key: 'title' }],
    })
    expect(range).toMatchObject({
      props: { min: 1930 },
      texts: { label: 'year' },
    })
    expect(range).not.toHaveProperty('props.label')
    expect(tabs).toMatchObject({
      slots: { default: [{ name: 'Tab', texts: { label: 'tabA' } }] },
    })
  })

  it('keeps literal text, also in text props', () => {
    const result = compile('<Range label="Jahr"><p>Rund 800 Jahre</p></Range>')
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    expect(result.texts).toEqual({})
    expect(result.compiled.tree[0]).toMatchObject({ props: { label: 'Jahr' } })
  })

  it('takes a text as a required prop and as the prop a slot replaces', () => {
    expect(errorsOf('<Range :label="texts.year"><p>x</p></Range>')).toEqual([])
    expect(errorsOf('<Dialog :label="texts.open"><p>x</p></Dialog>')).toEqual(
      [],
    )
    expect(
      errorsOf(
        '<Dialog :label="texts.open"><template #trigger>Open</template><p>x</p></Dialog>',
      ).map((e) => e.message),
    ).toEqual([expect.stringContaining('not both')])
  })

  it('takes a text in several places, and lists it once', () => {
    const result = compile(
      `<Tabs><Tab value="mon" :label="texts.mon"><h3>{{ texts.mon }}</h3><p>{{ texts.hours }}</p></Tab></Tabs>
<h2>{{ texts.hours }}</h2>
<p :title="texts.note">{{ texts.note }}</p>`,
    )
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    expect(result.texts).toEqual({
      mon: 'plain',
      hours: 'plain',
      note: 'plain',
    })
    const [tabs, heading, note] = result.compiled.tree.filter(
      (node) => node.kind !== 'text',
    )
    expect(tabs).toMatchObject({
      slots: {
        default: [
          {
            texts: { label: 'mon' },
            slots: {
              default: [
                { tag: 'h3', children: [{ kind: 'reference', key: 'mon' }] },
                { tag: 'p', children: [{ kind: 'reference', key: 'hours' }] },
              ],
            },
          },
        ],
      },
    })
    expect(heading).toMatchObject({
      children: [{ kind: 'reference', key: 'hours' }],
    })
    expect(note).toMatchObject({
      texts: { title: 'note' },
      children: [{ kind: 'reference', key: 'note' }],
    })
  })

  it('allows any identifier as a key', () => {
    expect(errorsOf('<p>{{ texts.constructor }}</p>')).toEqual([])
  })

  // Each source is refused with a message that contains the text, on the line.
  it.each([
    ['<p>Rund {{ texts.people }} Einwohner</p>', 'whole content', 1],
    ['<p>{{ texts.a }}{{ texts.b }}</p>', 'whole content', 1],
    ['<p>{{ texts.a }}<b>x</b></p>', 'whole content', 1],
    ['{{ texts.title }}', 'at the top level', 1],
    ['<Dialog label="x">{{ texts.body }}</Dialog>', 'directly between', 1],
    [
      '<Dialog><template #trigger>{{ texts.open }}</template><p>x</p></Dialog>',
      'directly in <template #trigger>',
      1,
    ],
    [
      '<ParagraphLink key="l">{{ texts.label }}</ParagraphLink>',
      'takes no content',
      1,
    ],
    [
      '<ParagraphImage key="a" :alt="texts.alt" />',
      'its values go in paragraphs',
      1,
    ],
    ['<div :id="texts.c" />', 'words, not structure', 1],
    ['<a href="#x" :href="texts.target">x</a>', 'only title and aria-label', 1],
    [
      '<Tabs :default="texts.a"><Tab value="a" label="A"><p>a</p></Tab></Tabs>',
      'only a text prop',
      1,
    ],
    ["<p>{{ texts['title'] }}</p>", 'texts.<key>', 1],
    ['<p>{{ texts.lead.short }}</p>', 'texts.<key>', 1],
    ['<p>{{ texts }}</p>', 'texts.<key>', 1],
    ['<p>{{ texts.Title }}</p>', 'a key starts with a lowercase letter', 1],
    [
      "<script setup>\nconst texts = { a: 'b' }\n</script>",
      'taken by the paragraph',
      2,
    ],
  ])('refuses %s', (source, message, line) => {
    const errors = errorsOf(source.replace(/\\n/g, '\n'))
    expect(errors.map((e) => e.message).join('\n')).toContain(message)
    expect(errors.find((e) => e.message.includes(message))?.line).toBe(line)
  })

  // The element it suggests must be one the place takes: a trigger and an
  // inline component take no <p>.
  it.each([
    ['{{ texts.title }}', '(<p>{{ texts.title }}</p>)'],
    [
      '<Dialog label="x">{{ texts.body }}</Dialog>',
      '(<p>{{ texts.body }}</p>)',
    ],
    [
      '<Dialog><template #trigger>{{ texts.open }}</template><p>x</p></Dialog>',
      '(<span>{{ texts.open }}</span>)',
    ],
    [
      '<Dialog><template #trigger>{{ texts.open }}</template><p>x</p></Dialog>',
      ':label="texts.open" on <Dialog> instead of the slot',
    ],
    [
      '<p><Countdown to="2027-06-11"><template #ended>{{ texts.ended }}</template></Countdown></p>',
      '(<span>{{ texts.ended }}</span>)',
    ],
  ])('suggests for %s: %s', (source, suggestion) => {
    const errors = errorsOf(source)
    expect(errors.map((e) => e.message).join('\n')).toContain(suggestion)
  })
})

describe('markup texts of the paragraph', () => {
  it.each([
    'div',
    'section',
    'article',
    'aside',
    'header',
    'footer',
    'li',
    'dd',
    'blockquote',
    'td',
    'th',
    'figcaption',
  ])('takes one as the whole content of <%s>', (tag) => {
    const wrap: Record<string, (inner: string) => string> = {
      li: (inner) => `<ul>${inner}</ul>`,
      dd: (inner) => `<dl><dt>Term</dt>${inner}</dl>`,
      td: (inner) => `<table><tbody><tr>${inner}</tr></tbody></table>`,
      th: (inner) => `<table><thead><tr>${inner}</tr></thead></table>`,
      figcaption: (inner) => `<figure>${inner}</figure>`,
    }
    const element = `<${tag} class="intro" v-html="texts.intro">\n</${tag}>`
    const result = compile((wrap[tag] ?? ((inner) => inner))(element))
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    expect(result.texts).toEqual({ intro: 'markup' })
    const node = JSON.stringify(result.compiled.tree)
    expect(node).toContain(
      `"tag":"${tag}","children":[{"kind":"markup","key":"intro"}]`,
    )
  })

  it('takes one in several places, and lists it once', () => {
    const result = compile(
      '<div v-html="texts.intro" /><section v-html="texts.intro" />',
    )
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    expect(result.texts).toEqual({ intro: 'markup' })
  })

  it('lists markup and plain texts with their roles', () => {
    const result = compile(
      '<h2>{{ texts.title }}</h2><section v-html="texts.body" />',
    )
    if (!result.success) throw new Error(JSON.stringify(result.errors))
    expect(result.texts).toEqual({ title: 'plain', body: 'markup' })
  })

  // Each source is refused with a message that contains the text, on the line.
  it.each([
    ['<p v-html="texts.intro" />', 'container element', 1],
    ['<h2 v-html="texts.intro" />', 'container element', 1],
    ['<span v-html="texts.intro" />', 'container element', 1],
    ['<p><div v-html="texts.intro" /></p>', 'inside <p>', 1],
    ['<h2><span><div v-html="texts.intro" /></span></h2>', 'inside <h2>', 1],
    ['<a href="#x"><div v-html="texts.intro" /></a>', 'inside <a>', 1],
    [
      '<details><summary><div v-html="texts.intro" /></summary><p>x</p></details>',
      'inside <summary>',
      1,
    ],
    [
      '<table><caption><div v-html="texts.intro" /></caption></table>',
      'inside <caption>',
      1,
    ],
    [
      '<dl><dt><div v-html="texts.intro" /></dt><dd>x</dd></dl>',
      'inside <dt>',
      1,
    ],
    [
      '<Dialog label="x"><template #trigger><div v-html="texts.intro" /></template><p>x</p></Dialog>',
      'in a trigger',
      1,
    ],
    ['<div v-html="texts.intro">More</div>', 'whole content', 1],
    ['<div v-html="texts.intro"><p>x</p></div>', 'whole content', 1],
    ['<div v-html="x" />', 'only takes a markup text', 1],
    ['<div v-html="texts.a.b" />', 'texts.<key>', 1],
    ['<div v-html="texts.Intro" />', 'a key starts with a lowercase letter', 1],
    [
      '<p>{{ texts.intro }}</p>\n<div v-html="texts.intro" />',
      'texts.intro is a plain text in an earlier place, and a markup text here',
      2,
    ],
    [
      '<div v-html="texts.intro" />\n<Range :label="texts.intro"><p>x</p></Range>',
      'texts.intro is a markup text in an earlier place, and a plain text here',
      2,
    ],
    [
      '<ParagraphImage key="a" v-html="texts.intro" />',
      'a markup text goes on a container element',
      1,
    ],
    [
      '<Dialog label="x" v-html="texts.intro"><p>x</p></Dialog>',
      'a markup text goes on a container element',
      1,
    ],
  ])('refuses %s', (source, message, line) => {
    const errors = errorsOf(source)
    expect(errors.map((e) => e.message).join('\n')).toContain(message)
    expect(errors.find((e) => e.message.includes(message))?.line).toBe(line)
  })
})

describe('scoping and renaming', () => {
  it('renames what is global on the page; the renderer prefixes the selectors', () => {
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
        selector: `.steps-${s}`,
        declarations: [['counter-reset', `step-${s} list-item`]],
      },
      {
        type: 'rule',
        selector: `.step-${s}::before, .step-${s}:hover`,
        declarations: [
          ['content', `counter(step-${s})`],
          ['animation', `pop-${s} 1s both`],
        ],
      },
      {
        // Not in the markup (a placed paragraph's own class): as written.
        type: 'rule',
        selector: `.tip`,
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
            selector: `.steps-${s}`,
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

  it('scopes the rules of an @editing block, as written', () => {
    const result = compiled(
      `<div class="pics">x</div>\n<style>\n@editing { .pics { display: contents } }\n</style>`,
    )
    const s = result.scope
    expect(result.css).toEqual([
      {
        type: 'at',
        name: 'editing',
        params: '',
        children: [
          {
            type: 'rule',
            selector: `.pics-${s}`,
            declarations: [['display', 'contents']],
          },
        ],
      },
    ])
  })

  it('renames the classes in :has() and :not() too', () => {
    const result = compiled(
      `<div class="card"><p class="note">x</p></div>\n<style>\n.card:has(.note):not(.card-wide) { gap: 0 }\n</style>`,
    )
    const s = result.scope
    expect(result.css[0]).toMatchObject({
      selector: `.card-${s}:has(.note-${s}):not(.card-wide)`,
    })
  })
})

describe("the site's classes", () => {
  const siteContext: CompilerContext = {
    ...context,
    siteClasses: {
      button: {
        description: 'A call to action.',
        modifiers: { 'is-secondary': 'Outlined.' },
      },
      'rich-text': { description: 'Formatted text.' },
    },
  }

  const compileWith = (source: string) =>
    compileComposition(source, siteContext)

  function compiledWith(source: string): CompiledComposition {
    const result = compileWith(source)
    if (!result.success) {
      throw new Error(JSON.stringify(result.errors, null, 2))
    }
    return result.compiled
  }

  const warningsOf = (source: string) =>
    compileWith(source).warnings.map((w) => w.message)

  const classesOf = (result: CompiledComposition) =>
    nodesInOrder(result.tree)
      .map((node) => node.class)
      .filter(Boolean)

  const SOURCE = `<div class="actions"><a class="button cta" href="#a">A</a><ParagraphLink key="l" class="button is-secondary" /></div>
<Pointer class="rich-text area">x</Pointer>
<style>
.actions .button { margin-top: 0 }
.cta.button { order: 1 }
.actions:has(.button):not(.rich-text) { gap: 0 }
</style>`

  it('keeps them and their modifiers as written, on elements, paragraphs and components; the others take the scope', () => {
    const result = compiledWith(SOURCE)
    const s = result.scope
    expect(classesOf(result)).toEqual([
      `actions-${s}`,
      `button cta-${s}`,
      'button is-secondary',
      `rich-text area-${s}`,
    ])
  })

  it('keeps them as written in the CSS too', () => {
    const result = compiledWith(SOURCE)
    const s = result.scope
    expect(
      result.css.map((node) => ('selector' in node ? node.selector : null)),
    ).toEqual([
      `.actions-${s} .button`,
      `.cta-${s}.button`,
      `.actions-${s}:has(.button):not(.rich-text)`,
    ])
  })

  it('renames them where the project lists none', () => {
    const result = compiled('<a class="button" href="#a">A</a>')
    expect(classesOf(result)).toEqual([`button-${result.scope}`])
  })

  it('warns about a modifier without its class', () => {
    expect(warningsOf('<a class="is-secondary" href="#a">A</a>')).toEqual([
      'class "is-secondary" only works together with "button" on the same element.',
    ])
    expect(
      warningsOf('<a class="button is-secondary" href="#a">A</a>'),
    ).toEqual([])
  })

  it("warns about one on a panel: the site's rules may show it while it's inactive", () => {
    expect(
      warningsOf(
        '<Tabs class="rich-text"><Tab value="a" label="A" class="rich-text">x</Tab></Tabs>',
      ),
    ).toEqual([
      'class "rich-text" is the site\'s: on a <Tab>, its rules may show the panel while it\'s inactive. Put it on an element inside.',
    ])
  })

  it("still warns about a display on the panel's own class beside it", () => {
    expect(
      warningsOf(
        '<Tabs><Tab value="a" label="A" class="day rich-text">x</Tab></Tabs>\n<style>\n.day { display: grid }\n</style>',
      ).join('\n'),
    ).toContain(".day is on a <Tab>'s panel")
  })
})

describe("the site's controls", () => {
  const messages = (source: string) => {
    const result = compile(source)
    return {
      errors: result.success ? [] : result.errors.map((e) => e.message),
      warnings: result.warnings.map((w) => w.message),
    }
  }

  it("leaves out an icon slot without unstyled: the site's controls show the site's icon", () => {
    const { errors, warnings } = messages(
      '<Slides>\n<template #prev><Icon name="arrow-right" /></template>\n<Slide label="A">a</Slide>\n</Slides>',
    )
    expect(errors).toEqual([])
    expect(warnings.join('\n')).toContain(
      '<template #prev> only shows with unstyled',
    )
  })

  it('shows it with unstyled', () => {
    const { errors, warnings } = messages(
      '<Slides unstyled>\n<template #prev><Icon name="arrow-right" /></template>\n<Slide label="A">a</Slide>\n</Slides>',
    )
    expect(errors).toEqual([])
    expect(warnings).toEqual([])
  })

  it('refuses a paragraph in a slot that would never show', () => {
    const { errors } = messages(
      '<Dialog label="Open">\n<template #close><ParagraphImage key="x" /></template>\nText\n</Dialog>',
    )
    expect(errors.join('\n')).toContain('a paragraph in it would never show')
  })

  it('compiles a before and after', () => {
    const { errors } = messages(
      '<Compare class="seefeld" label="Then and now" value="30">\n<template #before><ParagraphImage key="a" /></template>\n<template #after><ParagraphImage key="b" /></template>\n<p>Then</p>\n</Compare>',
    )
    expect(errors).toEqual([])
  })

  it.each([
    ['<Compare><template #before>a</template></Compare>', 'needs label'],
    ['<Compare label="x" value="120" />', 'between 0 and 100'],
  ])('refuses %s', (source, message) => {
    expect(messages(source).errors.join('\n')).toContain(message)
  })
})

describe('countdown', () => {
  const messages = (source: string) => {
    const result = compile(source)
    return {
      errors: result.success ? [] : result.errors.map((e) => e.message),
      warnings: result.warnings.map((w) => w.message),
    }
  }

  it('stands in a sentence and in a trigger', () => {
    expect(
      messages(
        '<p>Noch <Countdown to="2999-06-11T10:00" smallest="days" /> bis zum Fest</p>',
      ).errors,
    ).toEqual([])
    expect(
      messages(
        '<Tabs><Tab value="a"><template #trigger>In <Countdown to="2999-06-11" smallest="minutes" /></template>a</Tab></Tabs>',
      ).errors,
    ).toEqual([])
  })

  it('stores the moment as written, and says nothing while it lies ahead', () => {
    const result = compile('<Countdown to="2999-06-11T10:00+02:00" />')
    expect(result.warnings).toEqual([])
    expect(
      result.success && (result.compiled.tree[0] as { props: object }).props,
    ).toMatchObject({ to: '2999-06-11T10:00+02:00' })
  })

  it.each([
    ['<Countdown to="11.06.2027" />', 'a date and time ("2027-06-11T10:00")'],
    ['<Countdown to="2027-02-29" />', "there's no 2027-02-29"],
    ['<Countdown to="2027-06-11T25:00" />', "there's no 2027-06-11T25:00"],
    ['<Countdown />', 'needs to'],
  ])('refuses %s', (source, message) => {
    expect(messages(source).errors.join('\n')).toContain(message)
  })

  it('warns about a moment that has passed, naming today', () => {
    const { errors, warnings } = messages('<Countdown to="2020-01-01" />')
    expect(errors).toEqual([])
    const today = new Date().toISOString().slice(0, 10)
    expect(warnings.join('\n')).toContain(
      `2020-01-01 has passed (today is ${today}), so it shows its end: right if the event is over, otherwise check the year.`,
    )
  })

  it('takes the default for labels it has no', () => {
    expect(
      messages('<Countdown to="2999-01-01" labels="loud" />').warnings.join(
        '\n',
      ),
    ).toContain(
      `"loud" isn't one of its values (any more), so it takes its default. It's one of long, short, none.`,
    )
  })

  it('refuses a paragraph in #ended, which never shows while editing', () => {
    const { errors } = messages(
      '<Countdown to="2999-01-01"><template #ended><ParagraphImage key="x" /></template></Countdown>',
    )
    expect(errors.join('\n')).toContain(
      "<template #ended> isn't shown while editing",
    )
    expect(
      messages(
        '<Countdown to="2999-01-01"><template #ended>Das Fest läuft!</template></Countdown>',
      ).errors,
    ).toEqual([])
  })
})

describe('drift: stored as written, left out by the renderer', () => {
  // What a project may remove while compositions still use it: a warning, so
  // that an edit elsewhere still compiles.
  function drift(source: string) {
    const result = compile(source)
    expect(result.success ? [] : result.errors).toEqual([])
    return { result, warnings: result.warnings.map((w) => w.message) }
  }

  it.each([
    ['<div id="bk-toolbar" />'],
    ['<div id="nuxt-root" />'],
    ['<div id="v-0" />'],
  ])('keeps a reserved id %s, with a warning', (source) => {
    const { result, warnings } = drift(source)
    expect(warnings.join('\n')).toContain(
      "taken by the site or the editor, so it's left out",
    )
    expect(
      result.success && (result.compiled.tree[0] as { id?: string }).id,
    ).toBeTruthy()
  })

  it('keeps an icon the site has no more, which shows nothing', () => {
    const { result, warnings } = drift('<Icon name="nope" />')
    expect(warnings.join('\n')).toContain(
      '"nope" isn\'t one of its values (any more), so <Icon> shows nothing',
    )
    expect(
      result.success && (result.compiled.tree[0] as { props: object }).props,
    ).toEqual({ name: 'nope' })
  })

  it('leaves out a prop the component has no more', () => {
    const { result, warnings } = drift('<CountTo to="3" speed="fast" />')
    expect(warnings.join('\n')).toContain(
      'has no prop "speed", so it\'s left out',
    )
    expect(
      result.success && (result.compiled.tree[0] as { props: object }).props,
    ).toEqual({ to: 3 })
  })

  it('names every unknown token of a value, also in a style attribute', () => {
    const { warnings } = drift(
      '<div style="margin: var(--space-huge) var(--space-tiny)" />',
    )
    expect(warnings.join('\n')).toContain('var(--space-huge)')
    expect(warnings.join('\n')).toContain('var(--space-tiny)')
  })

  it("doesn't take the composition's own properties in a style for tokens", () => {
    const { warnings } = drift(
      '<div class="a" style="color: var(--color-accent)" />\n<style>\n.a { --color-accent: red }\n</style>',
    )
    expect(warnings.join('\n')).not.toContain('var(--color-accent)')
  })

  it("refuses an enum value where the renderer would drop the component's content", () => {
    const errors = errorsOf('<Badge tone="loud"><p>Text</p></Badge>', {
      Badge: {
        props: {
          tone: { type: 'enum', values: ['calm', 'warm'], required: true },
        },
        slots: { default: { content: 'flow' } },
        root: 'span',
      },
    })
    expect(errors.map((e) => e.message).join('\n')).toContain(
      '<Badge> tone: one of calm, warm',
    )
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

  it('builds a size above the scale on its largest token', () => {
    expect(warningsOf('font-size: 4rem')).toContain(
      '4rem: above every size; calc(var(--text-h2) * 2) would grow with it.',
    )
    expect(warningsOf('margin-top: -7.5rem')).toContain(
      '-7.5rem: above every step; calc(var(--space-lg) * -2.5) would build on it.',
    )
    // Just above: the largest is the nearest.
    expect(warningsOf('font-size: 33px')).toContain(
      'the nearest size is var(--text-h2)',
    )
  })

  it('never names a step of 0 for a length that has one', () => {
    const result = compileComposition(
      '<div class="a" />\n<style>\n.a { gap: 0.25rem }\n</style>',
      {
        ...context,
        tokens: {
          space: {
            label: 'Spacing',
            kind: 'space',
            property: '--space-{name}',
            tokens: {
              none: { value: 'none', cssValue: '0' },
              xs: { value: 'xs', cssValue: '0.5rem' },
            },
          },
        },
      },
    )
    // 4px is as far from 0 as from 8px.
    expect(result.warnings.map((w) => w.message)).toEqual([
      'CSS: gap: 0.25rem: the nearest step is var(--space-xs) (8px).',
    ])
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

    it("doesn't warn where the panels are shown anyway or only while editing, or for a state or a pseudo-element", () => {
      expect(
        panelWarnings(
          [
            '@container (min-width: 48rem) { .day { display: block } }',
            '@editing { .day { display: block } }',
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
