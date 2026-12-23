// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileComposition } from '../server/compiler'
import type { CompilerContext } from '../server/compiler/types'
import type { CompositionTokens } from '../types'
import { ALLOWED_ELEMENTS } from '../shared/markup'
import type { CompositionChildNode } from '../shared/format'
import { scopeOf } from '../shared/scope'
import { buildChildren } from './children'
import { checkNesting } from './nesting'
import { writeGuide } from './guide'
import { checkTexts } from './texts'
import { checkOwnOptions } from './options'
import type { ChildType } from './composition'
import type { ContentFieldInput } from '#blokkli/agent/app/tools/schemas'
import Tabs from '../blokkli/composition/components/Tabs/definition'
import Tab from '../blokkli/composition/components/Tab/definition'
import CountTo from '../blokkli/composition/components/CountTo/definition'
import Dialog from '../blokkli/composition/components/Dialog/definition'
import Popover from '../blokkli/composition/components/Popover/definition'
import Steps from '../blokkli/composition/components/Steps/definition'
import Step from '../blokkli/composition/components/Step/definition'
import Pointer from '../blokkli/composition/components/Pointer/definition'
import Range from '../blokkli/composition/components/Range/definition'
import Compare from '../blokkli/composition/components/Compare/definition'
import Countdown from '../blokkli/composition/components/Countdown/definition'

const components = {
  Tabs,
  Tab,
  CountTo,
  Dialog,
  Popover,
  Steps,
  Step,
  Pointer,
  Range,
  Compare,
  Countdown,
}

const context: CompilerContext = {
  paragraphs: {
    ParagraphImage: { bundle: 'image', rootTag: 'div' },
    ParagraphLink: { bundle: 'link', rootTag: 'a' },
  },
  components,
  tokens: {},
  reservedIds: ['__nuxt'],
}

const types: Record<string, ChildType> = {
  image: {
    tag: 'ParagraphImage',
    label: 'Image',
    fields: [
      {
        name: 'field_media',
        label: 'Media',
        kind: 'reference',
        targetType: 'media',
      },
    ],
    rootTag: 'div',
    template: { tags: ['div', 'img'], classes: ['photo'], dynamic: true },
  },
  link: {
    tag: 'ParagraphLink',
    label: 'Link',
    fields: [{ name: 'field_link', label: 'Link', kind: 'link' }],
    textField: { name: 'field_title', maxLength: 20 },
    rootTag: 'a',
    template: { tags: ['a', 'span'], classes: [], dynamic: false },
  },
}

// jsdom's import.meta.url isn't a file URL.
const fixture = (name: string) =>
  readFileSync(
    resolve(__dirname, `../server/compiler/__fixtures__/${name}.composition`),
    'utf8',
  )

function compile(source: string) {
  const result = compileComposition(source, context)
  if (!result.success) throw new Error(JSON.stringify(result.errors))
  return result
}

describe('the stored source', () => {
  it('belongs to its output by the scope', () => {
    const written = compile(fixture('mitmachen'))
    // What the editor checks of a stored source (readSource).
    expect(scopeOf(written.source)).toBe(written.compiled.scope)
    expect(scopeOf(written.source + ' ')).not.toBe(written.compiled.scope)
  })
})

describe('buildChildren', () => {
  const hero = { key: 'hero', bundle: 'image' }
  const cta = { key: 'cta', bundle: 'link' }
  const link = (value: ContentFieldInput) => ({
    cta: { contentFields: { field_link: value, field_title: 'Read more' } },
  })
  const errorOf = (result: ReturnType<typeof buildChildren>) =>
    'error' in result ? result.error : ''

  it("sets the fields by their names, in add_paragraphs' shapes", () => {
    expect(
      buildChildren(
        types,
        ['image', 'link'],
        [hero, cta],
        {
          hero: { contentFields: { field_media: { target_id: '405' } } },
          cta: {
            contentFields: {
              field_link: { uri: 'entity:node/12' },
              field_title: 'Read more',
            },
          },
        },
        [],
      ),
    ).toMatchObject({
      children: [
        {
          bundle: 'image',
          values: [
            {
              fieldName: 'field_media',
              fieldValue: { entityType: 'media', entityId: '405' },
            },
          ],
          options: { bkCompositionKey: 'hero' },
        },
        {
          bundle: 'link',
          values: [
            { fieldName: 'field_link', fieldValue: 'entity:node/12' },
            { fieldName: 'field_title', fieldValue: 'Read more' },
          ],
          options: { bkCompositionKey: 'cta' },
        },
      ],
    })
  })

  it('needs every field of a new paragraph', () => {
    expect(errorOf(buildChildren(types, ['image'], [hero], {}, []))).toContain(
      '<ParagraphImage key="hero"> is new: paragraphs.hero.contentFields needs field_media, a media item from search_media',
    )
    expect(
      errorOf(
        buildChildren(
          types,
          ['link'],
          [cta],
          { cta: { contentFields: { field_link: 'entity:node/1' } } },
          [],
        ),
      ),
    ).toContain(
      '<ParagraphLink key="cta"> is new: paragraphs.cta.contentFields needs field_title',
    )
  })

  it('takes the forms of a link, and refuses anything else', () => {
    for (const value of [
      'entity:node/12',
      'entity:media/405',
      'internal:/de/baden',
      'https://example.com',
      'mailto:info@example.com',
      'tel:+41000000000',
    ]) {
      expect(
        buildChildren(types, ['link'], [cta], link(value), []),
        value,
      ).toHaveProperty('children')
    }
    for (const value of ['/de/baden', 'javascript:alert(1)', 'entity:node/x']) {
      expect(
        errorOf(buildChildren(types, ['link'], [cta], link(value), [])),
      ).toContain(`field_link "${value}": a link URI`)
    }
  })

  it("refuses a link's title: the label is its own field", () => {
    expect(
      errorOf(
        buildChildren(
          types,
          ['link'],
          [cta],
          link({ uri: 'entity:node/1', title: 'Read' }),
          [],
        ),
      ),
    ).toContain('field_link takes the URI alone: its label is field_title.')
  })

  it("takes a reference of the field's type, by its ID", () => {
    for (const value of [
      { entityType: 'node', entityId: '4' },
      { entityType: 'media', entityId: 'x' },
      '405',
    ]) {
      expect(
        errorOf(
          buildChildren(
            types,
            ['image'],
            [hero],
            { hero: { contentFields: { field_media: value } } },
            [],
          ),
        ),
      ).toContain('<ParagraphImage key="hero"> field_media')
    }
  })

  it('keeps the label within its length', () => {
    expect(
      errorOf(
        buildChildren(
          types,
          ['link'],
          [cta],
          {
            cta: {
              contentFields: {
                field_link: 'entity:node/1',
                field_title: 'A label far too long for it',
              },
            },
          },
          [],
        ),
      ),
    ).toContain('field_title has at most 20 characters (it has 27)')
  })

  it("keeps a paragraph by its key, and leaves out what isn't written", () => {
    const result = buildChildren(types, ['image'], [hero], {}, [
      {
        uuid: 'u1',
        bundle: 'image',
        isVisible: true,
        options: { bkCompositionKey: 'hero' },
      },
    ])
    expect(result).toEqual({
      children: [
        {
          bundle: 'image',
          blockUuid: 'u1',
          values: [],
          options: { bkCompositionKey: 'hero' },
        },
      ],
    })
  })

  it("refuses an unknown field, values without a tag, and a type the field doesn't take", () => {
    const error = errorOf(
      buildChildren(
        types,
        ['image'],
        [hero, cta],
        {
          hero: {
            contentFields: {
              field_media: { entityType: 'media', entityId: '4' },
              field_src: 'x.jpg',
            },
          },
          ...link('entity:node/1'),
          teaser: { contentFields: {} },
        },
        [],
      ),
    )
    expect(error).toContain(
      '<ParagraphImage key="hero"> has no field field_src. It takes: field_media.',
    )
    expect(error).toContain(
      '<ParagraphLink key="cta">: this composition doesn\'t take ParagraphLink paragraphs.',
    )
    expect(error).toContain(
      'paragraphs.teaser: the source places no paragraph with this key.',
    )
  })
})

describe('checkNesting', () => {
  const markup = (node: CompositionChildNode) =>
    node.bundle === 'image'
      ? {
          html: '<div class="photo"><img src="x.jpg"></div>',
          tag: 'ParagraphImage',
        }
      : { html: '<a href="/x"><span>Label</span></a>', tag: 'ParagraphLink' }
  const messagesOf = (source: string) => {
    const result = compile(source)
    return checkNesting(result.compiled.tree, result.lines, markup, components)
  }

  it('refuses what the parser moves, splits or adds, with the line', () => {
    expect(
      messagesOf(
        '<div>\n  <p class="lead">Text <ParagraphImage key="hero" /></p>\n</div>',
      ),
    ).toEqual([
      {
        message:
          'the browser\'s HTML parser moves the <div> of <ParagraphImage key="hero"> out of <p>: <p> may not hold it. Use another element.',
        line: 2,
      },
    ])
    expect(
      messagesOf('<a href="#x">\n  <ParagraphLink key="cta" />\n</a>')[0],
    ).toMatchObject({ line: 2 })
    expect(messagesOf('<table>\n  <tr><td>Cell</td></tr>\n</table>')).toEqual([
      {
        message:
          "the browser's HTML parser adds a <tbody> inside <table>: write it out.",
        line: 1,
      },
    ])
  })

  it('writes a component as its root, and its trigger in a <button>', () => {
    expect(
      messagesOf('<p>\n  <Tabs><Tab value="a" label="A">x</Tab></Tabs>\n</p>'),
    ).toMatchObject([{ line: 2 }])
    expect(
      messagesOf(
        '<Tabs><Tab value="mon"><template #trigger>Monday</template><h3>Monday</h3></Tab></Tabs>',
      ),
    ).toEqual([])
  })

  it('keeps a dialog out of a <p>, and a popover in it with phrasing content', () => {
    expect(
      messagesOf('<p>\n  Read <Dialog label="more">The story.</Dialog>\n</p>'),
    ).toMatchObject([{ line: 2 }])
    expect(
      messagesOf(
        '<p>The <Popover label="Sechseläuten">spring <em>festival</em></Popover> in April.</p>',
      ),
    ).toEqual([])
    expect(
      messagesOf(
        '<p>\n  The <Popover label="Sechseläuten"><div>A festival.</div></Popover>\n</p>',
      ),
    ).not.toEqual([])
    expect(
      messagesOf(
        '<div><Popover label="Menu"><ul><li>One</li></ul></Popover></div>',
      ),
    ).toEqual([])
  })

  it('keeps steps out of a <p>, and in a list item', () => {
    expect(
      messagesOf('<p>\n  <Steps><Step>One</Step></Steps>\n</p>'),
    ).toMatchObject([{ line: 2 }])
    expect(
      messagesOf(
        '<Steps><ol><li><Step><h3>1850</h3><p>A fire.</p></Step></li></ol></Steps>',
      ),
    ).toEqual([])
  })

  it('passes a composition the parser keeps', () => {
    for (const name of ['hero', 'programme', 'mitmachen', 'chronik']) {
      expect(messagesOf(fixture(name))).toEqual([])
    }
  })
})

describe('writeGuide', () => {
  const tokens: CompositionTokens = {
    breakpoints: {
      md: { label: 'M', minWidth: '48rem' },
      xl: { label: 'XL', minWidth: '80rem' },
    },
    groups: {
      text: {
        label: 'Text sizes',
        kind: 'text',
        property: '--text-{name}',
        tokens: {
          h1: {
            value: 'h1',
            description: 'The page title size.',
            cssValue: { min: '2.125rem', max: '3.5rem' },
            properties: { 'line-height': '1.08' },
          },
        },
      },
    },
    frame: {
      ranges: {
        0: { vw: 100, px: -32 },
        768: { vw: 100, px: -64 },
        1264: { px: 1200 },
      },
    },
  }

  it('writes the rules, the paragraphs, the tokens and the site', () => {
    const guide = writeGuide({
      tokens,
      types,
      reservedIds: ['__nuxt'],
      site: '## This site\n\nThe site part.',
      components,
      componentGuides: { Tabs: 'One panel at a time.' },
      textsField: { name: 'field_texts', markup: true },
    })
    for (const tag of Object.keys(ALLOWED_ELEMENTS)) {
      expect(guide).toContain('`' + tag + '`')
    }
    expect(guide).toContain('The site part.')
    expect(guide).toContain('`<ParagraphImage key />`')
    expect(guide).toContain(
      '`field_media`: a media item from **search_media**.',
    )
    // The editor measures each image's box: the agent gives it a shape.
    expect(guide).toContain('the editor measures its box')
    expect(guide).toContain('`<ParagraphLink key />`')
    expect(guide).toContain('`field_link`: a link URI')
    expect(guide).toContain('`field_title`: its label')
    // Where the values go; their shape is the tools' schema.
    expect(guide).toContain('in **paragraphs**, by its key')
    expect(guide).not.toContain('"entityType"')
    expect(guide).toContain('A card that is one link')
    // A link's label is its own field, even where compositions have texts.
    expect(guide).toContain('in plain words, not a `{{ texts.… }}`')
    expect(guide).toContain('`--text-{name}--line-height`')
    expect(guide).toContain(
      '| `h1` | 34px–56px | 1.08 | The page title size. |',
    )
    // Beyond the scale: built on its largest size.
    expect(guide).toContain('`calc(var(--text-h1) * 2)`')
    expect(guide).toContain('`@container (min-width: 48rem)` (md)')
    expect(guide).toContain(
      '**Its width:** 288px on a 320px phone, 704px on a 768px tablet, 1200px on a 1440px desktop; 1200px at most.',
    )
    expect(guide).toContain(
      '`xl` never applies: the composition is never that wide.',
    )
    expect(guide).toContain('`__nuxt`')
    expect(guide).toContain('### `<Tabs default>…</Tabs>`')
    expect(guide).toContain('### `<Tab value label>…</Tab>`')
    expect(guide).toContain('### `<CountTo to from duration />`')
    expect(guide).toContain('### `<Countdown to smallest labels />`')
    expect(guide).toContain(
      "`to` (a date and time, the site's local time (`2027-06-11T10:00`), required)",
    )
    expect(guide).toContain('One panel at a time.')
    expect(guide).toContain('`<h2>{{ texts.title }}</h2>`')
    expect(guide).toContain('update_text_fields\n    (`field_texts:<key>`)')
    expect(guide).not.toContain('They are not\n  translated.')
    // A text shown twice has one key; content isn't written twice.
    const words = guide.replace(/\s+/g, ' ')
    expect(words).toContain('has one key, which each place refers to')
    expect(words).toContain('give that place a key of its own')
    expect(words).toContain('never a second copy of the content')
    expect(words).not.toContain('is referred to once')
    expect(guide).toContain('`<div class="intro" v-html="texts.intro" />`')
    expect(guide).toContain('running text with them is a markup text')
    expect(guide).toContain(
      'mechanics (`<Tabs>`, `<Dialog>`, `<Popover>`, `<Steps>`, below)',
    )
    // Only the mechanics with triggers handle events.
    const events = guide
      .split('\n')
      .find((l) => l.includes("A mechanic's trigger ("))
    expect(events).toContain('`<Tabs>`')
    expect(events).not.toContain('`<Steps>`')
  })

  it('says nothing about sizes beyond the scale without text sizes', () => {
    const guide = writeGuide({
      tokens: { ...tokens, groups: {} },
      types,
      reservedIds: [],
      site: '',
      components,
      componentGuides: {},
      textsField: null,
    })
    expect(guide).not.toContain('beyond the scale')
  })

  it("describes each frame the paragraph's option picks", () => {
    const guide = writeGuide({
      tokens: {
        ...tokens,
        frame: {
          option: 'width',
          widths: {
            content: {
              description: 'The text column.',
              ranges: {
                0: { vw: 100, px: -32 },
                768: { vw: 100, px: -64 },
                1024: { vw: 100, px: -448 },
                1296: { px: 752 },
              },
            },
            full: {
              description: 'The whole window: draw your own background.',
              ranges: { 0: { vw: 100 } },
            },
          },
        },
      },
      types,
      reservedIds: [],
      site: '',
      components,
      componentGuides: {},
      textsField: { name: 'field_texts', markup: true },
    })
    expect(guide).toContain(
      "**Its frame** is the paragraph's option `width`: set it in `options` when you create or update the composition (a change of the frame alone: set_paragraph_options). Editors may switch it: design for each.",
    )
    expect(guide).toContain(
      '  - `content`: The text column. 288px on a 320px phone, 704px on a 768px tablet, 752px on a 1440px desktop; 960px at most. `xl` never applies in it.',
    )
    expect(guide).toContain(
      '  - `full`: The whole window: draw your own background. 320px on a 320px phone, 768px on a 768px tablet, 1440px on a 1440px desktop; it grows with the window.',
    )
  })

  describe("the site's classes", () => {
    const input = {
      types,
      reservedIds: [],
      site: '',
      components,
      componentGuides: {},
      textsField: { name: 'field_texts', markup: true },
    }

    it('lists them with their modifiers, and sends the agent to them', () => {
      const guide = writeGuide({
        ...input,
        tokens: {
          ...tokens,
          classes: {
            button: {
              description: 'Solid red, 48 px high.',
              modifiers: { 'is-secondary': 'Outlined.' },
            },
            'rich-text': { description: 'Formatted text.' },
          },
        },
      })
      expect(guide).toContain("## The site's classes")
      expect(guide).toContain('- `button`: Solid red, 48 px high.')
      expect(guide).toContain('  - `is-secondary`: Outlined.')
      expect(guide).toContain('- `rich-text`: Formatted text.')
      expect(guide).toContain('`class="button is-secondary"`')
      expect(guide).toContain("Except the site's classes (below)")
      expect(guide).toContain("give it one of the site's classes (below)")
      expect(guide).toContain("Where one of the site's classes (below)")
      expect(guide).toContain("**The site's classes first**")
      expect(guide).not.toContain('SITE_CLASSES')
      expect(guide).not.toContain('STYLE')
    })

    it('leaves out names that markup refuses', () => {
      const guide = writeGuide({
        ...input,
        tokens: {
          ...tokens,
          classes: {
            'md:flex': { description: 'A Tailwind variant.' },
            'bk-x': { description: "The editor's." },
          },
        },
      })
      expect(guide).not.toContain("## The site's classes")
      expect(guide).not.toContain('A Tailwind variant.')
    })

    it('writes the texts without them where the project lists none', () => {
      const guide = writeGuide({ ...input, tokens })
      expect(guide).not.toContain("## The site's classes")
      expect(guide).toContain("doesn't reach your\nelements. You can style")
      expect(guide).toContain('style it as a button or a link yourself')
      expect(guide).toContain(
        "Style its elements through the container's class",
      )
      expect(guide).not.toContain('SITE_CLASSES')
      expect(guide).not.toContain('STYLE')
    })
  })

  it('leaves out markup texts where the field of texts takes none', () => {
    const guide = writeGuide({
      tokens,
      types,
      reservedIds: [],
      site: '',
      components,
      componentGuides: {},
      textsField: { name: 'field_texts', markup: false },
    })
    expect(guide).toContain('`<h2>{{ texts.title }}</h2>`')
    expect(guide).toContain('A text is plain: no bold word or link inside it.')
    expect(guide).not.toContain('v-html')
  })

  it('writes an item that goes inside at any depth after its container, once', () => {
    const guide = writeGuide({
      tokens,
      types,
      reservedIds: [],
      site: '',
      components,
      componentGuides: {},
      textsField: null,
    })
    const steps = guide.indexOf('### `<Steps offset>…</Steps>`')
    const step = guide.indexOf('### `<Step>…</Step>`')
    expect(steps).toBeGreaterThan(-1)
    expect(step).toBeGreaterThan(steps)
    expect(guide.split('### `<Step>…</Step>`')).toHaveLength(2)
    expect(guide).toContain(
      'Between its tags any markup, with `<Step>` anywhere inside.',
    )
    expect(guide).toContain('Only inside `<Steps>`, at any depth.')
    expect(guide).toContain('### `<Range label min max step value>…</Range>`')
    // Without a field of texts, texts are written into the markup.
    expect(guide).toContain('They are not\n  translated.')
    expect(guide).not.toContain('{{ texts.')
    // The components' examples refer to texts: their words go there instead.
    expect(guide).toContain('write the words in its place')
  })

  it("names the site's controls, and the slots that only show with unstyled", () => {
    const guide = writeGuide({
      tokens,
      types,
      reservedIds: [],
      site: '',
      components,
      componentGuides: {},
      textsField: null,
    })
    expect(guide).toContain(
      "**The site's controls look the same in every composition:**",
    )
    expect(guide).toMatch(/styles the controls of `<Dialog>`, `<Compare>`/)
    expect(guide).toContain(
      "`<template #close>`: a trigger's content, only with `unstyled`.",
    )
    expect(guide).toContain('### `<Compare label value unstyled>…</Compare>`')
  })
})

describe('checkTexts', () => {
  const plain = (...keys: string[]) =>
    Object.fromEntries(keys.map((key) => [key, 'plain' as const]))
  const messages = (r: ReturnType<typeof checkTexts>) =>
    'errors' in r
      ? r.errors.map((m) => m.message)
      : r.warnings.map((m) => m.message)
  /** Stored texts, all of them plain unless `roles` says otherwise. */
  const stored = (
    texts: Record<string, string> = {},
    roles: Record<string, 'plain' | 'markup'> = {},
  ) => ({ texts, roles: { ...plain(...Object.keys(texts)), ...roles } })
  const field = { name: 'field_texts', markup: true }
  const plainField = { name: 'field_texts', markup: false }

  it('takes a text for every reference, given or stored', () => {
    const result = checkTexts(
      plain('title', 'lead'),
      { title: 'Neu' },
      stored({ lead: 'Gespeichert' }),
      field,
      [],
    )
    expect(result).toEqual({
      textKeys: { title: 'plain', lead: 'plain' },
      texts: { title: 'Neu' },
      warnings: [],
    })
  })

  it('refuses a reference without a text, and a text without a reference', () => {
    const result = checkTexts(
      plain('title', 'lead', 'note'),
      { lead: '', extra: 'Zu viel' },
      stored({ lead: 'Gespeichert', note: 'Gespeichert' }),
      field,
      [],
    )
    expect(messages(result)).toEqual([
      'the text "extra" has no reference in the source: refer to it as texts.extra, or leave it out',
      'the source refers to texts.title, which has no text: give it in texts',
      // An empty text removes the stored one.
      'the source refers to texts.lead, which has no text: give it in texts',
    ])
  })

  it('warns that a key the source drops loses its text in every language', () => {
    expect(
      messages(
        checkTexts(
          plain('title'),
          {},
          stored({ title: 'A', lead: 'B' }),
          field,
          ['German', 'French'],
        ),
      ),
    ).toEqual([
      'the source no longer refers to texts.lead: its text is deleted in every language, also in German, French',
    ])
    expect(
      messages(checkTexts(plain(), {}, stored({ lead: 'B' }), field, [])),
    ).toEqual([
      'the source no longer refers to texts.lead: its text is deleted in every language',
    ])
  })

  it('refuses texts for a type without them', () => {
    expect('errors' in checkTexts(plain('title'), {}, stored(), null, [])).toBe(
      true,
    )
    expect(
      'errors' in checkTexts(plain(), { title: 'A' }, stored(), null, []),
    ).toBe(true)
    expect(checkTexts(plain(), {}, stored(), null, [])).toEqual({
      textKeys: {},
      texts: {},
      warnings: [],
    })
  })

  it("doesn't take a key from the prototype", () => {
    expect(
      messages(checkTexts(plain(), { constructor: 'A' }, stored(), field, [])),
    ).toHaveLength(1)
    expect(
      messages(checkTexts(plain('constructor'), {}, stored(), field, [])),
    ).toEqual([
      'the source refers to texts.constructor, which has no text: give it in texts',
    ])
  })

  it('takes a markup text only where the field takes them', () => {
    const keys = { intro: 'markup' as const }
    const given = { intro: '<p>Hallo</p>' }
    expect(checkTexts(keys, given, stored(), field, [])).toEqual({
      textKeys: keys,
      texts: given,
      warnings: [],
    })
    expect(messages(checkTexts(keys, given, stored(), plainField, []))).toEqual(
      [
        'this type of composition takes no markup texts: refer to texts.intro as plain text, {{ texts.intro }} in an element of its own',
      ],
    )
  })

  it('takes a key that changes between plain and markup only with its text', () => {
    const before = stored({ intro: 'Hallo', title: 'Titel' })
    expect(
      messages(
        checkTexts({ intro: 'markup', title: 'plain' }, {}, before, field, [
          'German',
        ]),
      ),
    ).toEqual([
      'the role of texts.intro changes from plain to markup: give its text in texts again, as HTML',
    ])
    const back = stored({ intro: '<p>Hallo</p>' }, { intro: 'markup' })
    expect(messages(checkTexts(plain('intro'), {}, back, field, []))).toEqual([
      'the role of texts.intro changes from markup to plain: give its text in texts again, as plain text',
    ])
  })

  it('warns that a key changing between plain and markup loses its translations', () => {
    const before = stored({ intro: 'Hallo' })
    const keys = { intro: 'markup' as const }
    const given = { intro: '<p>Hallo</p>' }
    expect(
      messages(checkTexts(keys, given, before, field, ['German', 'French'])),
    ).toEqual([
      'the role of texts.intro changes from plain to markup: its text is deleted in German, French',
    ])
    expect(messages(checkTexts(keys, given, before, field, []))).toEqual([])
  })
})

describe('checkOwnOptions', () => {
  const available = [
    {
      property: 'document',
      option: {
        type: 'json',
        label: 'Composition',
        default: '{}',
        dataType: 'composition',
      },
    },
    {
      property: 'width',
      option: {
        type: 'radios',
        label: 'Width',
        default: 'content',
        options: { content: 'Content', wide: 'Wide', full: 'Full' },
      },
    },
    {
      property: 'dark',
      option: { type: 'checkbox', label: 'Dark', default: false },
    },
  ] as Parameters<typeof checkOwnOptions>[0]

  it('gives the values as the backend stores them', () => {
    expect(
      checkOwnOptions(available, 'document', { width: 'full', dark: true }),
    ).toEqual({ options: { width: 'full', dark: '1' } })
  })

  it("refuses the composition's own option, an unknown one and a wrong value", () => {
    expect(checkOwnOptions(available, 'document', { document: '{}' })).toEqual({
      error:
        'Option "document" is the composition itself: write it as the source.',
    })
    expect(checkOwnOptions(available, 'document', { size: 'large' })).toEqual({
      error:
        'Option "size" is not an option of the composition paragraph. Its options: width, dark.',
    })
    expect(checkOwnOptions(available, 'document', { width: 'huge' })).toEqual({
      error: 'Option "width" value must be one of: content, wide, full',
    })
  })
})
