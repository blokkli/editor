// The agent's guide to compositions: the rules of the compiler, the paragraph
// types a composition places, the components, the tokens, the breakpoints and
// the site's own part (`blokkli/composition/site.md`). What the compiler checks
// comes from its lists and the definitions, so the guide can't say otherwise.

import type {
  CompositionClass,
  CompositionComponent,
  CompositionComponentProp,
  CompositionFrameWidth,
  CompositionTokens,
} from '../types'
import { getLargestToken, getSiteClasses } from '../helpers'
import { describeFrameWidth, frameValues } from '../shared/frame'
import {
  ALLOWED_AT_RULES,
  ALLOWED_ELEMENTS,
  CLASS_PATTERN,
  FORBIDDEN_FUNCTIONS,
  GLOBAL_ATTRIBUTES,
  MARKUP_CONTAINERS,
  REFUSED_PROPERTIES,
  statefulComponents,
  triggeringComponents,
} from '../shared/markup'
import type { ChildType, CompositionTextsField } from './composition'

/** What the guide is written from: the project's definitions. */
export type GuideInput = {
  tokens: CompositionTokens
  /** The types a composition can place, by bundle. */
  types: Record<string, ChildType>
  /** The app's ids, which a composition's id may not take. */
  reservedIds: string[]
  /** The project's `site.md`. */
  site: string
  /** The components (mechanics and the project's primitives), by tag. */
  components: Record<string, CompositionComponent>
  /** Each component's `guide.md`, by tag. */
  componentGuides: Record<string, string>
  /** The field of compositions' texts; null when they have none. */
  textsField: CompositionTextsField | null
}

const code = (value: string) => '`' + value + '`'

/**
 * The introduction: what's refused and the way instead, naming the mechanics
 * and components only where the project has them.
 */
function intro(components: Record<string, CompositionComponent>): string {
  const list = (tags: string[]) =>
    tags.map((tag) => code(`<${tag}>`)).join(', ')
  const mechanics = list(statefulComponents(components))
  const triggering = list(triggeringComponents(components))
  const tags = list(
    Object.values(components)
      .filter((component) => !component.parent && !component.inside)
      .map((component) => component.tag),
  )
  const rows = mechanics
    ? {
        state: `State at runtime belongs to the mechanics (${mechanics}, below): style their \`data-state\` in CSS. Open and closed parts are \`<details>\`/\`<summary>\`.`,
        events: triggering
          ? `A mechanic's trigger (${triggering}), or \`<details>\`/\`<summary>\`.`
          : '`<details>`/`<summary>`, or `:hover`, `:focus-within` and `:target` in CSS.',
        classes:
          "A plain `class`, and `:nth-child()`, `:has()` or a mechanic's `data-state` in CSS.",
        elements: triggering
          ? "Images and links are the site's paragraphs, buttons a mechanic's triggers (below). No forms."
          : "Images and links are the site's paragraphs (below). No forms.",
      }
    : {
        state:
          'Nothing changes at runtime: open and closed parts are `<details>`/`<summary>`, hover and focus are CSS.',
        events:
          '`<details>`/`<summary>`, or `:hover`, `:focus-within` and `:target` in CSS.',
        classes: 'A plain `class`, and `:nth-child()` or `:has()` in CSS.',
        elements:
          "Images and links are the site's paragraphs (below). No forms.",
      }
  return `# Compositions

A composition is a bespoke section of a page that you design: markup that looks
like a Vue single-file component, with a \`<style>\` block. Use it when the site's
regular paragraph types can't express what the user wants.

## It looks like Vue, but nothing runs

Read this first. The markup is parsed with Vue's template parser, but it is
never executed. These are refused, with the alternative:

| Vue | Here |
| --- | --- |
| \`v-for\` | Write every element out. A value per element: a custom property in its \`style\` (\`style="--i: 3"\`) or \`:nth-child()\`. |
| \`v-if\`, \`v-show\` | ${rows.state} |
| \`@click\`, any event handler | ${rows.events} |
| Expressions (\`i * 2\`, \`a + 'px'\`, \`x ? a : b\`) | CSS computes: \`calc()\`, \`min()\`, \`clamp()\`, \`sin()\`, \`round()\`, \`mod()\`. |
| \`:class="{ big: x }"\` | ${rows.classes} |
| \`v-bind="obj"\`, \`:[name]\` | Write every attribute name out. |
| \`ref()\`, \`computed()\`, functions, imports | \`<script setup>\` holds constants only: \`const name = { … }\` with literal values. |
| \`<button>\`, \`<img>\`, \`<input>\`, forms, \`<script>\` | ${rows.elements} |

A binding names a value, nothing more: \`:value="start"\` (a constant),
\`:value="steps.first"\` (a member of one), or a literal (\`:value="40"\`).
\`{{ name }}\` the same.

\`<template>\` around the markup is optional.

There are ${tags ? 'three' : 'two'} kinds of tags:

- **HTML elements** (lowercase): the structure and the texts, yours to style.
- **Paragraphs** (\`<Paragraph…>\`): the site's own paragraphs, placed in your
  markup. Their content is a field the site manages (an image, a link).${
    tags
      ? `
- **Components** (capitalised, the rest): ${tags}. The mechanics among them
  bring behaviour.`
      : ''
  }`
}

const MEDIA_TEXT = `  - **Your CSS shapes its root**, like any other element: an \`aspect-ratio\`,
    a height or a grid cell, per container query where it changes. The image
    covers it, cropped around the media's focal point. In a box without a
    height, the image shows at its own ratio.
  - **You don't write its size:** the editor measures its box when it saves
    the composition, and the site loads the image for it, those in the first
    screen at once.
  - The alt text comes from the media item: you don't write one.`

const LINK_TEXT = `  - \`FIELD\`: a link URI, a page or another entity from **search_content**
    (\`entity:node/12\`, \`entity:taxonomy_term/7\`), a document or other media
    from **search_media** (\`entity:media/405\`), \`internal:/path\` for a path
    without an entity, or another site (\`https://…\`, \`mailto:\`, \`tel:\`).
  - It has no style of its own: STYLE.`

/** Where compositions have texts, the label is still words in the markup. */
const LABEL_NOT_A_TEXT = `  - \`FIELD\`: its label, in plain words, not a \`{{ texts.… }}\`: it's the
    paragraph's own field, which editors edit and translators translate.`

const LABEL_TEXT = `  - \`FIELD\`: its label, which editors can edit and translate.`

const LABEL_MORE = `    Write a document's type and size into it if the editor wants them shown
    (\`Programm als PDF · 1.2 MB\`).
  - **A card that is one link:** the label is plain text, so the link can't wrap
    the card. Put it on the card's title and stretch it over the card:
    \`.card { position: relative }\` and
    \`.card-link::after { content: ""; position: absolute; inset: 0 }\`. The title
    is then the link's name, the card's other texts aren't.`

const CSS_RULES = `## CSS

Write plain CSS for this section. Comments are fine. Every selector is scoped to
the composition: \`.card\` only matches inside it. Your classes are your own: a
class of the site's with the same name (\`.card\`) doesn't reach your
elements.SITE_CLASSES You can style the paragraphs' elements too (\`.hero img\`).

- **Your outermost element is yours:** the site's wrapper is around it (and is
  the container of your container queries), so style it, give it an id and
  query it like any other element.
- **Select by class and element,** with any pseudo-class (\`:hover\`,
  \`:focus-visible\`, \`:nth-child()\`, \`:has()\`). No ids in selectors, no escapes
  (\`\\:\`), no selector that is empty or starts with a combinator (\`> .x\`,
  \`~ .x\`).`

const CSS_MORE = `- **\`content\`** only takes \`""\`, \`counter(name)\` and \`counter(name, <style>)\`:
  no text in CSS.
- **Pseudo-elements** (\`::before\`, \`::after\`) are fine for decoration: rules,
  markers, overlays.
- **\`position\`:** \`relative\` and \`absolute\` work as usual. \`fixed\` stays inside
  the composition: it's placed relative to it, not to the window.
- **What sticks out shows:** a shadow, a negative margin, a picture breaking out
  of the column is drawn over what's around the composition. Mean it.
- **Your own custom properties** are fine, for a value several rules share.
- **Raw values** are allowed but warned about: use the tokens for colours,
  spacing, type sizes and fonts. The tool tells you when a value equals a token
  or comes close, and when the browser doesn't understand a declaration.BEYOND_SCALE
- **Motion:** animations and transitions are turned off for visitors who prefer
  reduced motion. Never hide content in the base style (\`opacity: 0\` on the
  element): put the start state in the keyframes (\`from { opacity: 0 }\`) with
  \`animation-fill-mode: backwards\` or \`both\`, so the content is there without
  the animation.
- **Reveals** (content that appears as it scrolls into view) are scroll-driven
  animations, inside \`@supports\`: browsers without them show the content without
  the animation. A stagger is an offset per element, with \`--i\` in each
  element's \`style\`:

  \`\`\`css
  @keyframes rise {
    from {
      opacity: 0;
      translate: 0 1rem;
    }
  }
  @supports (animation-timeline: view()) {
    .moment {
      animation: rise linear both;
      animation-timeline: view();
      animation-range: entry calc(var(--i) * 10%) cover
        calc(30% + var(--i) * 10%);
    }
  }
  \`\`\`

  \`animation-timeline\` comes after the \`animation\` shorthand, which resets it;
  no duration or delay (the scroll drives it). A reveal follows the scroll both
  ways: scrolling back up runs it backwards, in the lower part of the viewport.
  So content can't appear once and stay: if the editor asks for that, say that a
  reveal follows the scroll. Other scroll effects (parallax, progress bars) work
  the same way, with \`view()\` or \`scroll()\`. In the editor they're off: the
  sections show their end state.
- **While editing,** the page doesn't scroll and nothing sticks. Where the layout
  depends on scrolling or stacking (a \`<Steps>\` visual, pictures on top of each
  other), a few rules in \`@editing { … }\` give each paragraph its own box, so
  editors can point at it. They apply only in the editor, as if written outside
  the block, after the rules they change. Only that: the editor shows the page.`

const DESIGN = `## Design

- **Only tokens** for colours, spacing and type sizes: they are the site's
  design system. Pick by their description.SITE_CLASSES
- **Mobile first,** with container queries.
- **Contrast:** light text on a dark or coloured ground.
- **One clear hierarchy per section.**
- **Motion with care:** the section looks complete without it.
- **Align with layout, not offsets:** the sizes grow with the window, so a
  marker placed with \`top: 14px\` next to a heading drifts. Use grid or flex
  alignment (\`align-items: center\`, a shared row) instead.`

/** Markup texts, where the field of texts takes them. */
function describeMarkupTexts(hasSiteClasses: boolean): string {
  const containers = [...MARKUP_CONTAINERS].map(code).join(', ')
  return `
  - **Markup texts** hold running text with structure: paragraphs, lists,
    bold words, links. \`<div class="intro" v-html="texts.intro" />\` refers to
    one, and its text in \`texts\` is HTML, which the site filters with its
    text format. Headings, labels and short lines stay plain.
    - Only on ${containers}, as the element's whole content.
    - Not inside a \`<p>\`, a heading, a \`<dt>\`, an \`<a>\`, a \`<summary>\`, a
      \`<caption>\`, an inline element (\`<span>\`, …) or a trigger.
    - ${
      hasSiteClasses
        ? "Where one of the site's classes (below) is for formatted text, give it to the container. Otherwise style its elements through the container's class"
        : "Style its elements through the container's class"
    } (\`.intro p + p\`, \`.intro ul\`).
  - A key that changes between plain and markup is a new text: give it in
    \`texts\` again. Its translations are deleted.`
}

/** How texts are written: referred to by key where compositions have them. */
function describeTexts(
  textsField: CompositionTextsField | null,
  hasSiteClasses: boolean,
): string {
  if (!textsField) {
    return `- **Texts** are plain text in the markup, in the page's language. They are not
  translated. Where a component's example refers to a text
  (\`:label="texts.year"\`), write the words in its place (\`label="Jahr"\`).`
  }
  const plain = textsField.markup
    ? 'A plain text has no bold word or link inside it: running text with them is a markup text (below).'
    : 'A text is plain: no bold word or link inside it.'
  return `- **Texts** are written once, in \`texts\` beside the source (in the page's
  language), and referred to by their key: \`<h2>{{ texts.title }}</h2>\`.
  Editors edit them on the page, translators translate them.
  - A reference is the whole content of its element: \`<p>From {{ texts.date }}</p>\`
    is refused. ${plain}
  - \`title\` and \`aria-label\` take one (\`:title="texts.hint"\`), and so do the
    components' text props (\`:label="texts.tab_news"\`).
  - A key starts with a lowercase letter, then letters, digits and \`_\`. Each
    is referred to once. Labels that repeat (a price per card: "Adults",
    "Children") need a key each: a \`<table>\` with row and column heads
    (\`<th scope="row">\`) names each once, and is the better markup for them.
  - Literal text in the markup is never translated: write it only for what
    isn't words (\`→\`).
  - To change only a wording, write it with update_text_fields
    (\`${textsField.name}:<key>\`).${textsField.markup ? describeMarkupTexts(hasSiteClasses) : ''}`
}

function describeElements(
  reservedIds: string[],
  textsField: CompositionTextsField | null,
  hasSiteClasses: boolean,
): string {
  const elements = Object.entries(ALLOWED_ELEMENTS)
    .map(([tag, attrs]) =>
      attrs.length ? `${code(tag)} (${attrs.map(code).join(', ')})` : code(tag),
    )
    .join(', ')
  const reserved = ['`bk-`', '`blokkli`', '`v-` and a digit']
  return `## HTML elements

${elements}.

Every element takes ${['class', 'id', 'style', ...GLOBAL_ATTRIBUTES].map(code).join(', ')}.

${describeTexts(textsField, hasSiteClasses)}
- **\`<a href>\`** only for anchors on the page (\`href="#programm"\`). Every other
  link, to this site or another, is a link paragraph (below): the tool refuses
  any other \`href\`.
- **\`style\`** takes declarations (\`style="--i: 3; grid-column: span 2"\`), and
  \`:style\` an object of constants. Prefer classes; use \`style\` for a value per
  element.
- **\`aria-current\`** marks the current item of a timeline, a list of steps or
  dates (\`<li aria-current="step">\`; also \`page\`, \`date\`, \`time\`,
  \`location\`, \`true\`). Its look comes from \`[aria-current]\` in the CSS: a
  screen reader hears what the eye sees.
- **Ids** are rendered as written. Give an element one only where something
  should jump to it, from this composition or from anywhere else on the page
  (\`id="programm"\` for \`href="#programm"\`). Ids starting with ${reserved.join(', ')} are refused${reservedIds.length ? `, and so are ${reservedIds.map(code).join(', ')}` : ''}.
- **Nesting** must survive the browser's HTML parser: no block elements (\`div\`,
  \`p\`, \`figure\`, an image paragraph) inside a \`<p>\`, a heading or an \`<a>\`, no
  \`<a>\` inside an \`<a>\`. The tool refuses what the parser would move.`
}

/** A reference's value, as the tools take it. */
function referenceExample(type: string): string {
  return `{ "entityType": "${type}", "entityId": "${type === 'media' ? '405' : '12'}" }`
}

/** The values of one paragraph of this type, as `paragraphs` takes them. */
function exampleValues(child: ChildType): string {
  const media = child.fields.some(
    (f) => f.kind === 'reference' && f.targetType === 'media',
  )
  const values = [
    ...child.fields.map(
      (f) =>
        `"${f.name}": ${f.kind === 'link' ? '"entity:node/12"' : referenceExample(f.targetType ?? 'node')}`,
    ),
    ...(child.textField ? [`"${child.textField.name}": "Read more"`] : []),
  ]
  return `{ "${media ? 'hero' : 'cta'}": { "contentFields": { ${values.join(', ')} } } }`
}

function describeParagraphs(
  types: Record<string, ChildType>,
  hasSiteClasses: boolean,
  hasTexts: boolean,
): string {
  const entries = Object.values(types)
  if (!entries.length) return ''
  const lines = [
    '## Paragraphs',
    '',
    "A tag places one, self-closing. `key` is the paragraph's identity, unique within the composition, never rendered: keep it when you edit, or the paragraph is replaced. The class you give the tag (and an `id`, if something jumps to it) goes on the paragraph's root element. The tag takes nothing else.",
    '',
    `Its values go beside the source, in **paragraphs**, by its key, as add_paragraphs takes them: ${code(`paragraphs: ${exampleValues(entries[0]!)}`)}. A new paragraph needs each of its fields below; when you edit, a field you leave out keeps its value.`,
    '',
  ]
  for (const child of entries) {
    const fields = child.fields
    const media = fields.find(
      (f) => f.kind === 'reference' && f.targetType === 'media',
    )
    lines.push(`- **${code(`<${child.tag} key />`)}**: ${child.label}.`)
    const root = child.rootTag
    const classes = child.template.classes.filter((c) => CLASS_PATTERN.test(c))
    const markup = `Its markup: ${child.template.tags.map((t) => code(`<${t}>`)).join(', ')}${classes.length ? `, with the classes ${classes.map(code).join(', ')}` : ''}${child.template.dynamic ? ', depending on its content (**get_composition_html** shows what renders)' : ''}.`
    lines.push(
      `  - ${root ? `Its root is a ${code(`<${root}>`)}, with your class.` : 'Its root element depends on its content.'} ${markup}`,
    )
    for (const field of fields) {
      if (field === media) {
        lines.push(
          `  - \`${field.name}\`: a media item from **search_media**, ${code(referenceExample('media'))}.`,
        )
        lines.push(MEDIA_TEXT)
      } else if (field.kind === 'link') {
        lines.push(
          LINK_TEXT.replace('FIELD', field.name).replace(
            'STYLE',
            hasSiteClasses
              ? "give it one of the site's classes (below), or style it yourself"
              : 'style it as a button or a link yourself',
          ),
        )
      } else {
        const type = field.targetType ?? 'node'
        lines.push(
          `  - \`${field.name}\`: a ${type} entity (${field.label}), ${code(referenceExample(type))}.`,
        )
      }
    }
    if (child.textField) {
      lines.push(
        (hasTexts ? LABEL_NOT_A_TEXT : LABEL_TEXT).replace(
          'FIELD',
          child.textField.name,
        ),
        LABEL_MORE,
      )
    }
  }
  return lines.join('\n')
}

const COMPONENTS_TEXT = `## Components

Components bring behaviour, keyboard handling and ARIA, and the look is yours
(but for the site's controls, below): the mechanics give out their state as
\`data-*\` attributes and custom properties, and your CSS does the rest. Their props take literal values; a time is a CSS
time (\`duration="2s"\`, \`"800ms"\`), and a boolean prop is written bare. The
class you give a component goes on its root element, named with each one below.
The other elements it renders carry \`data-part\`, so you can select them:
\`.programme [data-part='trigger']\`. Their first state is rendered on the
server.`

/** The site's controls: the mechanics with an `unstyled` prop. */
function siteControlsText(tags: string[]): string {
  return `**The site's controls look the same in every composition:** the site
styles the controls of ${tags.map((tag) => code(`<${tag}>`)).join(', ')} (each one
below says which). Place and order them (their position, the gap between them, a
grid for them), but don't give them colours, sizes or shapes. Only when the brief asks for a control unlike the site's, write the
mechanic \`unstyled\`: then all of its controls are yours to style, and its icon
slots show.`
}

const TRIGGER_TEXT = `Where a trigger needs more than text (an image, an icon), a named slot replaces
\`label\`: \`<template #trigger>…</template>\`, inside the component or the
item it triggers, instead of \`label\`. The slot's text is then the trigger's
accessible name. A trigger is a \`<button>\`: select it by its \`data-part\`.
Only phrasing content inside it: no links, no block elements, no other
mechanics.`

function describeProp(name: string, prop: CompositionComponentProp): string {
  const type =
    prop.type === 'string' || prop.type === 'text'
      ? 'a text'
      : prop.type === 'number'
        ? `a number${prop.min !== undefined ? `, at least ${prop.min}` : ''}${prop.max !== undefined ? `, at most ${prop.max}` : ''}`
        : prop.type === 'time'
          ? 'a CSS time'
          : prop.type === 'datetime'
            ? `a date and time, the site's local time (${code('2027-06-11T10:00')})`
            : prop.type === 'boolean'
              ? 'written bare'
              : `one of ${prop.values.map(code).join(', ')}`
  const extra =
    'required' in prop && prop.required
      ? ', required'
      : prop.default !== undefined
        ? `, default ${code(String(prop.default))}`
        : ''
  return `${code(name)} (${type}${extra})`
}

/** One component: its tag with its props, slots and root, then its guide. */
function describeComponent(
  component: CompositionComponent,
  guide: string | undefined,
  /** The components that go inside it at any depth (`Step` in `Steps`). */
  items: string[] = [],
): string {
  const props = Object.keys(component.props)
  const open = [component.tag, ...props].join(' ')
  const between = component.slots?.default
  const signature = between ? `<${open}>…</${component.tag}>` : `<${open} />`
  const facts: string[] = []
  if (props.length) {
    facts.push(
      `Props: ${Object.entries(component.props)
        .map(([name, prop]) => describeProp(name, prop))
        .join(', ')}.`,
    )
  }
  if (component.parent) {
    facts.push(`Only directly inside ${code(`<${component.parent}>`)}.`)
  }
  if (component.inside) {
    facts.push(`Only inside ${code(`<${component.inside}>`)}, at any depth.`)
  }
  if (component.children) {
    facts.push(
      `Between its tags only ${component.children.map((tag) => code(`<${tag}>`)).join(', ')}.`,
    )
  }
  if (items.length) {
    facts.push(
      `Between its tags any markup, with ${items.map((tag) => code(`<${tag}>`)).join(', ')} anywhere inside.`,
    )
  }
  for (const [name, slot] of Object.entries(component.slots ?? {})) {
    if (name === 'default') continue
    facts.push(
      `${code(`<template #${name}>`)}${slot.replaces ? ` instead of ${code(slot.replaces)}` : ''}${slot.content === 'trigger' ? ": a trigger's content" : ''}${slot.requires ? `, only with ${code(slot.requires)}` : ''}.`,
    )
  }
  facts.push(
    component.panel
      ? `Its class goes on its panel (${code(`<${component.root}>`)}).`
      : `Root: ${code(`<${component.root}>`)}, with its class.`,
  )
  return [`### ${code(signature)}`, facts.join(' '), guide?.trim()]
    .filter(Boolean)
    .join('\n\n')
}

/**
 * The components, each item after its parent (`<Tab>` after `<Tabs>`, `<Step>`
 * after `<Steps>`), with the mechanics' general text first.
 */
function describeComponents(
  components: Record<string, CompositionComponent>,
  guides: Record<string, string>,
): string {
  const all = Object.values(components)
  if (!all.length) return ''
  const sections = [COMPONENTS_TEXT]
  const hasTriggers = all.some((component) =>
    Object.values(component.slots ?? {}).some(
      (slot) => slot.content === 'trigger',
    ),
  )
  if (hasTriggers) sections.push(TRIGGER_TEXT)
  const withControls = all
    .filter((component) => component.props.unstyled?.type === 'boolean')
    .map((component) => component.tag)
  if (withControls.length) sections.push(siteControlsText(withControls))
  for (const component of all.filter((c) => !c.parent && !c.inside)) {
    const items = all
      .filter((c) => c.inside === component.tag)
      .map((c) => c.tag)
    sections.push(describeComponent(component, guides[component.tag], items))
    for (const tag of [...(component.children ?? []), ...items]) {
      const child = components[tag]
      if (child) sections.push(describeComponent(child, guides[tag]))
    }
  }
  return sections.join('\n\n')
}

function toPx(value: string): string {
  const rem = /^([\d.]+)rem$/.exec(value)
  if (rem) return `${Math.round(Number(rem[1]) * 16)}px`
  return value
}

function describeWidthAndBreakpoints(t: CompositionTokens): string {
  const lines: string[] = []
  const breakpoints = Object.entries(t.breakpoints).filter(
    ([, b]) => b.minWidth,
  )
  if (breakpoints.length) {
    lines.push(
      `- **Breakpoints are container queries** on the composition's own width (its wrapper is the container): ${breakpoints.map(([id, b]) => `${code(`@container (min-width: ${b.minWidth})`)} (${id})`).join(', ')}. Mobile first: the base styles are the narrowest. Check what fits at each one.`,
    )
  }
  const frames = frameValues(t.frame)
  const [only] = frames
  if (only && only.value === null) {
    const width = describeWidth(only.width, t.breakpoints)
    const unreachable = width.unreachable.length
      ? ` ${width.unreachable.map(code).join(', ')} never ${width.unreachable.length > 1 ? 'apply' : 'applies'}: the composition is never that wide.`
      : ''
    lines.push(`- **Its width:** ${width.text}${unreachable}`)
  } else if (t.frame && 'option' in t.frame) {
    lines.push(
      `- **Its frame** is the paragraph's option ${code(t.frame.option)}: set it in \`options\` when you create or update the composition (a change of the frame alone: set_paragraph_options). Editors may switch it: design for each.`,
    )
    for (const { value, width: frame } of frames) {
      const width = describeWidth(frame, t.breakpoints)
      const unreachable = width.unreachable.length
        ? ` ${width.unreachable.map(code).join(', ')} never ${width.unreachable.length > 1 ? 'apply' : 'applies'} in it.`
        : ''
      lines.push(`  - ${code(value ?? '')}: ${width.text}${unreachable}`)
    }
  }
  return lines.join('\n')
}

/**
 * A frame's description and its width on a phone, a tablet and a desktop,
 * and the breakpoints it never reaches.
 */
function describeWidth(
  frame: CompositionFrameWidth,
  breakpoints: CompositionTokens['breakpoints'],
): { text: string; unreachable: string[] } {
  const width = describeFrameWidth(frame, breakpoints)
  const at = width.at
    .map((a) => `${a.width}px on a ${a.window}px ${a.device}`)
    .join(', ')
  const most = width.grows
    ? 'it grows with the window.'
    : `${width.widest}px at most.`
  const description = frame.description ? `${frame.description} ` : ''
  return {
    text: `${description}${at}; ${most}`,
    unreachable: width.unreachable,
  }
}

function describeCssLists(): string {
  return [
    `- **At-rules:** ${ALLOWED_AT_RULES.map((r) => code('@' + r)).join(', ')}. Refused: \`@import\`, \`@font-face\`, \`@layer\`, \`@property\`, \`@counter-style\`.`,
    `- **Refused functions:** ${FORBIDDEN_FUNCTIONS.filter(
      (f) => f !== 'expression' && f !== 'src',
    )
      .map((f) => code(f + '()'))
      .join(', ')}. Images are paragraphs.`,
    `- **Refused properties:** ${REFUSED_PROPERTIES.filter(
      (p) => !p.includes('binding') && p !== 'behavior',
    )
      .map(code)
      .join(', ')}.`,
  ].join('\n')
}

function describeValue(value: string | { min: string; max: string }): string {
  if (typeof value === 'string') return toPx(value)
  return `${toPx(value.min)}–${toPx(value.max)}`
}

function describeTokens(t: CompositionTokens): string {
  const lines = ['## Design tokens', '', 'Use them as custom properties.', '']
  for (const group of Object.values(t.groups)) {
    if (!group.property) continue
    const entries = Object.entries(group.tokens)
    const property = (name: string) => group.property!.replace('{name}', name)
    lines.push(
      `- **${group.label}** (${code(group.property)})${group.description ? `: ${group.description}` : ''}`,
    )
    const suffixes = [
      ...new Set(
        entries.flatMap(([, token]) => Object.keys(token.properties ?? {})),
      ),
    ]
    if (suffixes.length) {
      // A table: each token with the properties that come with it.
      lines.push(
        '',
        `  Each comes with its own properties, named ${suffixes.map((s) => code(`${property('{name}')}--${s}`)).join(', ')}, where the table has a value:`,
        '',
        `  | Token | ${group.kind === 'text' ? 'font-size' : 'value'} | ${suffixes.join(' | ')} | Use |`,
        `  | --- | --- | ${suffixes.map(() => '---').join(' | ')} | --- |`,
      )
      for (const [name, token] of entries) {
        const cells = suffixes.map((s) => token.properties?.[s] ?? '')
        lines.push(
          `  | ${code(name)} | ${token.cssValue ? describeValue(token.cssValue) : ''} | ${cells.join(' | ')} | ${token.description ?? ''} |`,
        )
      }
      lines.push('')
      continue
    }
    lines.push(
      '  ' +
        entries
          .map(([name, token]) => {
            const label =
              token.label && token.label.toLowerCase() !== name.toLowerCase()
                ? ` (${token.label})`
                : ''
            const what =
              token.description ??
              (token.cssValue && group.kind !== 'font'
                ? describeValue(token.cssValue)
                : '')
            return `${code(name)}${label}${what ? `: ${what}` : ''}`
          })
          .join('; ') +
        '.',
    )
  }
  return lines.join('\n')
}

/**
 * The site's classes a composition may use: their names stay as written, so
 * the site's rules style the element.
 */
function describeSiteClasses(
  classes: Record<string, CompositionClass>,
): string {
  const entries = Object.entries(classes)
  if (!entries.length) return ''
  const withModifier = entries.find(
    ([, definition]) => Object.keys(definition.modifiers ?? {}).length,
  )
  const example = withModifier
    ? `${withModifier[0]} ${Object.keys(withModifier[1].modifiers!)[0]}`
    : null
  const lines = [
    "## The site's classes",
    '',
    "The site's own classes: they keep their names in your markup, so the site's rules style the element. Use them where they fit, instead of styling your own.",
    '',
    "- **Place them, don't restyle them:** your CSS may give them a margin, a grid cell or an order (`.actions .x { margin-top: var(--space-sm) }`), but no colours, sizes or shapes. For another look, use a class of your own instead.",
  ]
  if (example) {
    lines.push(
      `- **A modifier goes with its class,** on the same element: ${code(`class="${example}"`)}.`,
    )
  }
  lines.push('')
  for (const [name, definition] of entries) {
    lines.push(`- ${code(name)}: ${definition.description}`)
    for (const [modifier, description] of Object.entries(
      definition.modifiers ?? {},
    )) {
      lines.push(`  - ${code(modifier)}: ${description}`)
    }
  }
  return lines.join('\n')
}

/** The guide, for the agent: read once before writing a composition. */
export function writeGuide(input: GuideInput): string {
  const siteClasses = getSiteClasses(input.tokens)
  const hasSiteClasses = Object.keys(siteClasses).length > 0
  const largestText = getLargestToken(input.tokens.groups, 'text')
  return [
    intro(input.components),
    input.site.trim(),
    describeElements(input.reservedIds, input.textsField, hasSiteClasses),
    describeParagraphs(input.types, hasSiteClasses, !!input.textsField),
    describeComponents(input.components, input.componentGuides),
    [
      CSS_RULES.replace(
        'SITE_CLASSES',
        hasSiteClasses
          ? " Except the site's classes (below): they keep their names, and the site's rules reach them."
          : '',
      ),
      describeWidthAndBreakpoints(input.tokens),
      describeCssLists(),
      CSS_MORE.replace(
        'BEYOND_SCALE',
        largestText
          ? `\n  A size beyond the scale can build on a token: ${code(`calc(var(${largestText.property}) * 2)`)}.`
          : '',
      ),
    ]
      .filter(Boolean)
      .join('\n'),
    describeTokens(input.tokens),
    describeSiteClasses(siteClasses),
    DESIGN.replace(
      'SITE_CLASSES',
      hasSiteClasses
        ? "\n- **The site's classes first** for what they describe (a button, a link,\n  formatted text): the section then looks like the rest of the site."
        : '',
    ),
  ]
    .filter(Boolean)
    .join('\n\n')
}
