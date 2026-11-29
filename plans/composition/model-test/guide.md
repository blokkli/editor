# Compositions

A composition is a bespoke section of a page that you design: markup that looks
like a Vue single-file component, with a `<style>` block. Use it when the site's
regular paragraph types can't express what the user wants.

## It looks like Vue, but nothing runs

Read this first. The markup is parsed with Vue's template parser, but it is
never executed. These are refused, with the alternative:

| Vue                                               | Here                                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `v-for`                                           | Write every element out. A value per element: a custom property in its `style` (`style="--i: 3"`) or `:nth-child()`. |
| `v-if`, `v-show`                                  | State at runtime belongs to the mechanics (below): style their `data-state` in CSS.                                  |
| `@click`, any event handler                       | A mechanic's trigger (`<Tabs>`, `<Dialog>`, …).                                                                      |
| Expressions (`i * 2`, `a + 'px'`, `x ? a : b`)    | CSS computes: `calc()`, `min()`, `clamp()`, `sin()`, `round()`, `mod()`.                                             |
| `:class="{ big: x }"`                             | A plain `class`, and `:nth-child()` or a mechanic's `data-state` in CSS.                                             |
| `v-bind="obj"`, `:[name]`                         | Write every attribute name out.                                                                                      |
| `ref()`, `computed()`, functions, imports         | `<script setup>` holds constants only: `const name = { … }` with literal values.                                     |
| `<button>`, `<img>`, `<input>`, forms, `<script>` | Buttons are link paragraphs or a mechanic's triggers; images are image paragraphs. No forms.                         |

A binding names a value, nothing more: `:image-style="hero"` (a constant),
`:image-style="cards.first"` (a member of one), or a literal
(`:image-style="{ ratio: '1/1' }"`). `{{ name }}` the same.

## The source

```vue
<script setup>
const heroImage = {
  width: { base: '100%', lg: '50%' },
  ratio: '4/3',
  priority: true,
}
</script>

<template>
  <div class="hero">
    <div class="copy">
      <p class="eyebrow">Summer 2026</p>
      <h2 class="title">Swim in the Aare this summer</h2>
      <p class="lead">
        Four new bathing spots, <strong>supervised</strong> every weekend.
      </p>
      <ParagraphLink key="spots" class="cta" link="entity:node/12"
        >Find a bathing spot</ParagraphLink
      >
    </div>
    <ParagraphImage
      key="hero-image"
      class="media"
      media="42"
      :image-style="heroImage"
    />
  </div>
</template>

<style>
.hero {
  display: grid;
  gap: var(--space-md);
  padding: var(--space-lg) var(--space-sm);
  background: var(--color-primary);
  color: var(--color-white);
}
@container (min-width: 64rem) {
  .hero {
    grid-template-columns: 1fr 1fr;
    align-items: end;
  }
}
.title {
  font-family: var(--font-serif);
  font-size: var(--text-h1);
  line-height: var(--text-h1--line-height);
}
</style>
```

`<template>` around the markup is optional.

### Three kinds of tags

- **HTML elements** (lowercase): the structure and the texts, yours to style.
- **Paragraphs** (`<Paragraph…>`): the site's own paragraphs, placed in your
  markup. Their content is a field the site manages (an image, a link).
- **Primitives and mechanics** (capitalised): `<Icon>`, and the mechanics that
  bring behaviour (`<Tabs>`, `<Dialog>`, …).

### HTML elements

`section`, `div`, `header`, `footer`, `article`, `aside`, `h1`–`h6`, `p`,
`span`, `strong`, `em`, `b`, `i`, `small`, `mark`, `sup`, `sub`, `abbr`, `br`,
`hr`, `ul`, `ol` (`start`, `reversed`), `li`, `dl`, `dt`, `dd`, `a` (`href`,
anchors only), `figure`, `figcaption`, `blockquote`, `q`, `cite`, `time`
(`datetime`), `details` (`open`, `name`), `summary`, `table`, `caption`,
`thead`, `tbody`, `tfoot`, `tr`, `th` (`colspan`, `rowspan`, `scope`), `td`
(`colspan`, `rowspan`).

Every element takes `class`, `id`, `style`, `title`, `lang`, `dir`, `hidden`,
`aria-label` and `aria-hidden`.

- **Headings:** the page's title is its `<h1>`, in the site's header above every
  section. Start your headings at `<h2>`, and don't repeat the title. The
  exception: the page's option "Header" is "None" (**get_page_structure** shows
  it) and yours is the page's first section. Then the header is gone, and your
  section writes the title as its `<h1>`. If a brief puts the title into your
  section while the header is on, don't repeat it: ask the editor to switch the
  header off.
- **Texts** are plain text in the markup, in the page's language. They are not
  translated.
- **`<a href>`** only for anchors on the page (`href="#programm"`). Every other
  link, to this site or another, is a `<ParagraphLink>`: the tool refuses any
  other `href`.
- **`style`** takes declarations (`style="--i: 3; grid-column: span 2"`), and
  `:style` an object of constants. Prefer classes; use `style` for a value per
  element.
- **Ids** are rendered as written. Give an element one only where something
  should jump to it, from this composition or from anywhere else on the page
  (`id="programm"` for `href="#programm"`). Ids starting with `bk-`, `blokkli`
  or `v-` and a digit are refused.
- **Nesting** must survive the browser's HTML parser: no block elements (`div`,
  `p`, `figure`, a `<ParagraphImage>`) inside a `<p>`, a heading or an `<a>`, no
  `<a>` inside an `<a>`. The tool refuses what the parser would move.

### Paragraphs

The class you give the tag (and an `id`, if something jumps to it) goes on the
paragraph's root element. `key` is the paragraph's identity, unique within the
composition, never rendered: keep it when you edit, or the paragraph is
replaced. The other attributes are its fields.

- **`<ParagraphImage key media :image-style>`**: an image from the media
  library. `media` is the media ID (from **search_media**). The alt text comes
  from the media item: you don't write one. Renders a `<div>` (your class) with
  an `<img>` inside.
  - **Your CSS sizes the `<div>`**, like any other element: a grid cell, a
    height, an `aspect-ratio`. The image covers it, cropped around the media's
    focal point. In a box without a height, the image shows at its ratio.
  - **`:image-style`** says how the image is shown, so the site loads the right
    file:
    - `width`: its share of the composition's width, per breakpoint (`base`,
      `sm`, `md`, `lg`: `{ base: '100%', md: '50%' }`), matching your CSS.
      Roughly is enough: leave the gaps out;
    - `ratio`: one value (`'4/3'`, `'1/1'`), the crop the site loads. Match it
      to the shape of the box at its largest; without it, the media's own ratio;
    - `priority: true` for the first image of the page (loads at once).
- **`<ParagraphLink key link>label</ParagraphLink>`**: every link but an anchor.
  `link` is a link URI: a page or another entity from **search_content**
  (`entity:node/12`, `entity:taxonomy_term/7`), a document or other media from
  **search_media** (`entity:media/405`), `internal:/path` for a path without an
  entity, or another site (`https://…`, `mailto:`, `tel:`). The label goes
  between the tags, and editors can edit and translate it; write a document's
  type and size into it if the editor wants them shown
  (`Programm als PDF · 1.2 MB`). Renders a single `<a>` (your class), phrasing
  content, so it can stand inside a sentence or a heading. It has no style of
  its own: style it as a button or a link yourself. An `<Icon>` goes beside it,
  not into the label.
  - **A card that is one link:** the label is plain text, so a `<ParagraphLink>`
    can't wrap the card. Put it on the card's title and stretch it over the
    card: `.card { position: relative }` and
    `.card-link::after { content: ""; position: absolute; inset: 0 }`. The title
    is then the link's name, the card's other texts aren't.

### Primitives

- **`<Icon name>`**: one of the site's icons as an inline `<svg>`, 1em square,
  in `currentColor`. Size it with `font-size` or `width`/`height` on its class.
  Names: `check`, `arrow-right`, `info`, `clock`, `document`, `download`,
  `play`, `plus`, `search`, `warning`.

### Mechanics

Mechanics bring behaviour, keyboard handling and ARIA, but no look. They give
out their state as `data-*` attributes and custom properties; your CSS does the
rest. Their props take literal values; a time is a CSS time (`duration="2s"`,
`"800ms"`), and a boolean prop is written bare (`<Slides loop>`). The class you
give a mechanic goes on its root element, named with each one below. The other
elements it renders carry `data-part`, so you can select them:
`.programme [data-part='trigger']`. Their first state is rendered on the server.

Where a trigger needs more than text (an image, an icon), a named slot replaces
`label`: `<template #trigger>…</template>`, inside the item it triggers
(`<Tab>`, `<Slide>`, `<Option>`, `<Dialog>`, `<Popover>`), instead of `label`.
The slot's text is then the trigger's accessible name. A trigger is a
`<button>`, without styles of its own on this site (see "The site's base
styles"). Only phrasing content inside it: no links, no block elements, no other
mechanics.

- **`<Tabs default>` with `<Tab value label>…</Tab>`**: tabs. Root: a `<div>`.
  Inside it the tab list (`data-part="list"`) with a trigger per tab
  (`data-part="trigger"`), then the panels (`data-part="panel"`, a `<div>` each;
  a `<Tab>`'s class goes on its panel). `data-state="active"` or `"inactive"` on
  triggers and panels. `default` is the `value` shown first.
  - **Inactive panels are hidden for you,** by a rule that any selector of yours
    outweighs. So don't set `display` on a panel's class (it would show the
    inactive ones too): put a `<div>` inside the panel for a grid or flex
    layout, or select `.day[data-state='active']`.
  - **Tabs on narrow widths, everything side by side on wide ones:** one
    `<Tabs>`, and a container query that shows every panel and hides the list.
    Never write a panel's content twice. The one exception is a tab's head: if
    the columns need heads, write it again at the top of its panel, as a
    heading, shown only above the switch. A trigger is a tab, not a heading, so
    don't keep the list visible as the columns' heads.

    ```vue
    <Tab value="mon" class="day">
      <template #trigger>Monday</template>
      <h3 class="day-head">Monday</h3>
      …
    </Tab>
    ```

    ```css
    .day-head {
      display: none;
    }
    @container (min-width: 48rem) {
      .days {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
      }
      .days [data-part='list'] {
        display: none;
      }
      .days [data-part='panel'] {
        display: block;
      }
      .day-head {
        display: block;
      }
    }
    ```

    For this, the panels must be direct children of the root: they are, after
    the list.

- **`<Slides>` with `<Slide label>…</Slide>`**: one slide at a time, follows a
  scroll-snap track. Root: a `<div>`; the track (`data-part="track"`), a `<div>`
  per slide (its class), previous/next (`data-part="prev"`, `"next"`), one dot
  per slide (`data-part="dot"`). Props: `loop`, `unstyled`. `data-state` on
  slides and dots; `--index` and `--count` on the root. The buttons and plain
  dots are the site's (its look, its icons): place them, don't restyle them;
  `unstyled` makes them yours, with `#prev`/`#next` for icons.
- **`<Choice default>` with `<Option value label>…</Option>`**: one option at a
  time, as a radio group (a filter by one category, an image switcher). Like
  `<Tabs>`: root `<div>`, triggers, a `<div>` per option, the inactive ones
  hidden for you.
- **`<Dialog label>…</Dialog>`**: a modal dialog (a lightbox, a video, a "read
  more"). Root: a `<div>` with the trigger (`data-part="trigger"`) and the
  dialog. Opens only on a click on the trigger; Esc, a close button of ours
  (`data-part="close"`) and a click on the backdrop close it. The close button
  and the backdrop are the site's (`unstyled` makes them yours); style the
  dialog's box (`data-part="dialog"`, a `<dialog>`), restrained.
- **`<Popover label>…</Popover>`**: a tooltip or a small menu next to its
  trigger. Root: a `<span>` with the trigger (`data-part="trigger"`) and the
  popover (`data-part="popover"`).
- **`<Steps offset>` with `<Step>…</Step>`**: scrollytelling. Root: a `<div>`,
  with any markup inside and the `<Step>`s at any depth (in a column, in an
  `<li>`); each Step's root is a `<div>`. The step whose top has crossed a line
  across the viewport (`offset`, 0.5) gets `data-state="active"`; `--index` and
  `--count` on the root, for everything inside it.
- **`<Pointer>`**: root: a `<div>`. `--x` and `--y` (0–1) on it, 0.5 at first,
  where the pointer left.
- **`<Range label min max step value>`**: a slider. Root: a `<div>` with the
  content, then the input (`data-part="input"`); its value as `--value` (0–1) on
  the root.
- **`<Compare label value unstyled>`** with `#before` and `#after`: before and
  after. Root: a `<div>` (`data-part="compare"`) with both pictures stacked,
  captions between its tags, and the site's handle; a press or a drag moves it.
- **`<CountTo to from duration>`**: a number that counts up from `from`
  (default 0) when it comes into view, in `duration` (default `1.5s`). Root: a
  `<span>`, so it can stand inside a `<p>` or a heading. Only the number, in the
  page's language's format (`1’177` in Swiss German): write units and words
  around it. It renders in the browser only: until then its space is held,
  empty. Under reduced motion it shows the number at once.
- **`<Countdown to smallest labels>`**: the time left to a moment in the site's
  local time (`to="2027-06-11T10:00"`), from days down to `smallest`. Root: a
  `<span>` (`role="timer"`) with a `<span>` per unit (`data-part="days"`,
  `"hours"`, `"minutes"`, `"seconds"`), each with its number and the unit's name
  in the page's language ("2 Tage"); `labels="none"` for numbers only. `#ended`
  (text only) shows once the time is up. Renders in the browser only, like
  `<CountTo>`.

For open and closed panels (an accordion, "show more"), use plain
`<details>`/`<summary>`: `name` on several makes them exclusive. Animate the
height with `::details-content` if you want.

## CSS

Write plain CSS for this section. Comments are fine. Every selector is scoped to
the composition: `.card` only matches inside it. You can style the paragraphs'
elements too (`.hero img`).

- **The site's base styles:** elements start without margins and padding,
  headings in the surrounding font size and weight, lists without bullets,
  buttons without background or border, borders `0 solid` (only a width is
  needed), images as blocks. Text is ink, in the sans font, at the body size:
  set these only where yours differ. Don't reset any of this again.
- **Focus rings are the site's:** every link and button gets an outline on
  `:focus-visible`. Don't draw your own. On a dark or coloured ground, set
  `--focus-color: var(--color-white)` on the element with the ground.
- **Its place on the page:** the site puts the section in the page's content
  column and spaces it from the sections around it: no outer margin, and no
  padding for that. Padding is for a section with its own ground (a coloured
  box). The column is 75rem (1200px) at most; on narrower windows it's the
  window less the gutters (1rem on each side, 2rem from 768px, 3rem from
  1024px). The section has no columns of its own: draw your grid, with
  `--space-grid` as the page's column gap if it should line up.
- **Your outermost element is yours:** the site's wrapper is around it (and is
  the container of your container queries), so style it, give it an id and query
  it like any other element.

- **Select by class and element,** with any pseudo-class (`:hover`,
  `:focus-visible`, `:nth-child()`, `:has()`). No ids in selectors, no escapes
  (`\:`), no selector that is empty or starts with a combinator (`> .x`,
  `~ .x`).
- **Breakpoints are container queries** on the composition's own width (its
  wrapper is the container): `@container (min-width: 30rem)` (sm), `48rem` (md),
  `64rem` (lg). Mobile first: the base styles are the narrowest. Check what fits
  at each one: at 48rem, three columns are about 15rem each.
- **At-rules:** `@media`, `@container`, `@supports`, `@keyframes`,
  `@starting-style`. Refused: `@import`, `@font-face`, `@layer`, `@property`,
  `@counter-style`.
- **Refused functions:** `url()`, `image-set()`, `image()`, `cross-fade()`,
  `element()`, `attr()`, `paint()`. Images are paragraphs.
- **`content`** only takes `""`, `counter(name)` and `counter(name, <style>)`:
  no text in CSS.
- **Refused properties:** `view-transition-name`, `view-transition-class`.
- **Pseudo-elements** (`::before`, `::after`) are fine for decoration: rules,
  markers, overlays.
- **`position`:** `relative` and `absolute` work as usual. `fixed` stays inside
  the composition: it's clipped there.
- **Your own custom properties** are fine, for a value several rules share
  (`.programme { --square: calc(var(--space-lg) + var(--space-xs)) }`).
- **Raw values** are allowed but warned about: use the tokens for colours,
  spacing, type sizes and fonts. The tool tells you when a value equals a token
  or comes close.
- **Motion:** animations and transitions are turned off for visitors who prefer
  reduced motion. Never hide content in the base style (`opacity: 0` on the
  element): put the start state in the keyframes (`from { opacity: 0 }`) with
  `animation-fill-mode: backwards` or `both`, so the content is there without
  the animation.
- **Reveals** (content that appears as it scrolls into view) are scroll-driven
  animations, inside `@supports`: browsers without them show the content without
  the animation. A stagger is an offset per element, with `--i` in each
  element's `style`:

  ```css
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
  ```

  `animation-timeline` comes after the `animation` shorthand, which resets it;
  no duration or delay (the scroll drives it). A reveal follows the scroll both
  ways: scrolling back up runs it backwards, in the lower part of the viewport.
  So content can't appear once and stay: if the editor asks for that, say that a
  reveal follows the scroll. Other scroll effects (parallax, progress bars) work
  the same way, with `view()` or `scroll()`.

## Design tokens

Use them as custom properties.

- **Colours** (`--color-{name}`): `white`; `ink` (text, rules and the dark
  ground); `muted` (secondary text); `line` (borders and dividers); `surface` (a
  light ground for boxes and sections); `primary` (the red of the coat of arms,
  used sparingly: one accent per section, white text on it); `primary-dark`;
  `primary-light` (a light, warm ground; ink text on it); `info` (blue);
  `info-light`; `success` (green); `success-light`; `warning-light` (light
  yellow).
- **Spacing** (`--space-{name}`): `none` (0), `xs` (0.5rem), `sm` (1rem), `md`
  (2rem), `lg` (3rem), `xl` (5rem), `grid` (the gap of the page grid; grows with
  the window), `section` (between sections; grows with the window).
- **Text sizes** (`--text-{name}`): `h1` (the page title size), `h2` (section
  headings), `h3`, `lead` (an introduction below a heading), `body`, `small`,
  `label` (eyebrows above headings, in uppercase: set
  `text-transform: uppercase` yourself). Set the font size and its line height
  together. The sizes grow with the window, from the narrowest to the widest;
  what each one comes with is its own property, named
  `--text-{name}--line-height`, `--text-{name}--font-weight` and
  `--text-{name}--letter-spacing`, where the table has a value:

  | Size    | font-size | line-height | font-weight | letter-spacing |
  | ------- | --------- | ----------- | ----------- | -------------- |
  | `h1`    | 34–56px   | 1.08        | 600         | -0.01em        |
  | `h2`    | 26–32px   | 1.2         | 600         |                |
  | `h3`    | 19–21px   | 1.3         | 700         |                |
  | `lead`  | 19–22px   | 1.5         |             |                |
  | `body`  | 17–18px   | 1.6         |             |                |
  | `small` | 15px      | 1.5         |             |                |
  | `label` | 14px      | 1.3         | 700         | 0.08em         |

  A size between two (a card title of about 26px) is the nearer token, or a
  `calc()` of one (`calc(var(--text-h3) * 1.25)`).

  h1, h2 and lead are in the serif font on this site.

- **Fonts** (`--font-{name}`): `sans` (Source Sans: texts, labels, small
  headings), `serif` (Source Serif: large headings and leads).

## Design

- **Only tokens** for colours, spacing and type sizes: they are the site's
  design system. Pick by their description.
- **Mobile first,** with container queries.
- **Contrast:** light text on a dark or coloured ground.
- **One clear hierarchy per section.**
- **Motion with care:** the section looks complete without it.
- **Align with layout, not offsets:** the sizes grow with the window, so a
  marker placed with `top: 14px` next to a heading drifts. Use grid or flex
  alignment (`align-items: center`, a shared row) instead.
