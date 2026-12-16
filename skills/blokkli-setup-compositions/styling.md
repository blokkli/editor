# Making compositions look like the site

The agent designs a composition from what `blokkli/composition/` tells it about
the site: tokens for its values, the site's classes for its signature elements,
`site.md` for what neither says. It reads all of it, with each component's
guide, in `get_composition_guide` before every composition: every line costs
context in every composition task. Describe the choice the agent makes, not
every value.

The docs list every option:
[the site's files](https://docs.blokk.li/modules/composition/site).

## 1. Inventory

Find in the site's frontend:

- where its design values live: custom properties in the theme
  (`:root { --color-ink: … }`), a Tailwind theme (`@theme`, or `tailwind.config`
  in v3), Sass variables;
- the containers a section can sit in: each one's content box (its width less
  its padding) per window width, and whether editors pick one with an option of
  the paragraph (a global `width`);
- its breakpoints;
- the few classes that carry its look and that a section needs: a button, a text
  link, the container of formatted text, a dark ground. Not layout utilities;
- its base styles: the reset, focus rings, what a bare `<h2>` or `<ul>` looks
  like.

**Done when** every value `tokens.ts` needs has its source in the site's CSS.

## 2. tokens.ts

```ts [blokkli/composition/tokens.ts]
import { defineCompositionTokens } from '#blokkli/composition/types'

export default defineCompositionTokens({
  // The frame around a composition, which the paragraph's option `width`
  // picks: its content box per window width.
  frame: {
    option: 'width',
    widths: {
      // 1200 px at most, a gutter of 16 px on each side, 32 px from 768 px on.
      wide: {
        description: "The page's wide container, aligned with the header.",
        ranges: {
          0: { vw: 100, px: -32 },
          768: { vw: 100, px: -64 },
          1264: { px: 1200 },
        },
      },
      full: {
        description: 'The whole window, edge to edge: no gutter.',
        ranges: { 0: { vw: 100 } },
      },
    },
  },
  breakpoints: {
    md: { label: 'Medium', minWidth: '48rem' },
    lg: { label: 'Large', minWidth: '64rem' },
  },
  groups: {
    color: {
      label: 'Colours',
      kind: 'color',
      property: '--color-{name}',
      tokens: {
        ink: {
          value: 'ink',
          description: 'Text, rules and the dark ground.',
          cssValue: '#1e1c1b',
        },
        primary: {
          value: 'primary',
          description: 'One accent per section, white text on it.',
          cssValue: '#a3212b',
        },
      },
    },
    space: {
      label: 'Spacing',
      kind: 'space',
      property: '--space-{name}',
      // The theme has no --space-*: every composition defines them.
      propertyValue: 'calc(var(--spacing) * {token})',
      tokens: {
        sm: { value: '4', cssValue: '1rem' },
        md: { value: '8', cssValue: '2rem' },
      },
    },
    text: {
      label: 'Text sizes',
      kind: 'text',
      property: '--text-{name}',
      tokens: {
        h2: {
          value: 'h2',
          description: 'Section headings.',
          cssValue: { min: '1.625rem', max: '2rem' },
          properties: { 'line-height': '1.2' },
        },
      },
    },
  },
  classes: {
    button: {
      description:
        'A call to action: solid red, white text, at least 48 px high. On a <ParagraphLink>.',
      modifiers: { 'is-secondary': 'Outlined, next to a button.' },
    },
  },
})
```

- **`property` names the theme's own custom properties:** `{name}` is the
  token's key (`--color-{name}` for `ink` is `--color-ink`), so stored CSS
  follows the theme. A group without `property` doesn't reach the agent. One
  pattern per group: tokens named another way (`--grid-gap` next to
  `--spacing-*`) get a group of their own.
- **The property must be in the compiled CSS,** not only in the theme's source:
  check the CSS the site serves. Tailwind v4 emits a theme variable only when
  something uses it; `@theme static { … }` emits them all.
- **`propertyValue` only where the theme has no custom property** (Sass,
  Tailwind v3, a JS theme through `@config`, which inlines its values): every
  composition then defines it when it renders, with the token's `value` for
  `{token}`. A token's own `propertyValue` wins. Without a `propertyValue`,
  `value` is unused.
- **`kind` and `cssValue`** make the compiler warn about raw values: it names
  the token a raw colour, spacing, font size or font family equals or comes
  close to. `cssValue` is what the token resolves to on the site; one that grows
  with the window is `{ min, max }`. A token without `cssValue` gets no
  warnings. It's a copy of the theme's value: update it with the theme.
- **`description`** says what the token is for and when to choose it. The agent
  picks by it.
- **`properties`** are values that come with a token, by suffix: a text size's
  line height is `--text-h2--line-height`. The guide lists them; compositions
  don't define them, so the theme must.
- **`breakpoints`** are the site's, from the smallest, with `minWidth`. The
  agent writes them as container queries on the composition's own width.
- **`frame`** is the container the composition paragraph's component renders a
  composition in. Placed images get their `sizes` from its width; the agent gets
  its width on a phone, a tablet and a desktop.
  - One frame for every composition: `{ description, ranges }`. When an option
    of the paragraph (its own or a global one, radios) picks the container:
    `{ option, widths: { <value>: { description, ranges } } }`, an entry per
    value; the component passes the value as `:frame` (setup.md).
  - `ranges`: the content box (width less `padding-inline`) from a window width
    on, `vw` percent of the window plus `px`, an entry wherever the container's
    CSS changes, its cap included. Derive them from the CSS: a gutter of 16 px
    on each side is `{ vw: 100, px: -32 }`; 10 of 12 columns with 14 px gutters
    is `{ vw: 83.33, px: -29 }`; a capped container is `{ px: 1200 }` from the
    window width where the cap starts. Then measure the content box in the
    browser in the middle of each range and at its edges.
  - `description` tells the agent what the frame is and looks like ("The text
    column, aligned with the text paragraphs"; "The whole window: no gutter").
  - A composition inside another paragraph fills its column: its images are then
    too large, never blurry.

## 3. The site's classes

- **`classes`** lists the ones a composition may use. The compiler keeps their
  names, so the site's rules apply. Every other class is the composition's own
  and renamed: a site rule for it doesn't reach it.
- **`description`** says what it's for and what of its look matters to the
  agent: its colours, its height, inline or block. `modifiers` are the classes
  that only go with it.
- **Names markup takes** (`card-title`, not `md:flex`), none starting with
  `bk-`; others are ignored.
- **Their rules go in a named cascade layer** (`@layer components { … }`;
  Tailwind's layers count). A composition's CSS is unlayered and wins over any
  layer. Unlayered site rules would win over the composition's instead, and over
  the rule that hides a tab's inactive panels.
- **Tailwind utilities** (`sr-only`, an `@utility`) are only generated when a
  scanned file names them, and compositions are stored in Drupal. Have Tailwind
  scan `tokens.ts`, which names them all:
  `@source '../../../blokkli/composition/tokens.ts';` (the path from the CSS
  file). Rules written in CSS need nothing.
- **A screen-reader-only class** (`sr-only`, `visually-hidden`) belongs in the
  list: text only screen readers hear, such as the label of an icon-only control
  or an empty table head. Without it, the agent writes that CSS into every
  composition.

## 4. site.md

Markdown next to `tokens.ts`, the site's part of the agent's guide. What tokens
and classes can't say:

- **Base styles:** what elements look like bare, the text's colour, font and
  size, the focus rings, the class for a dark ground.
- **Its place on the page:** the content column, the spacing between sections
  (the site's, so no outer margin), whether there's a grid to line up with.
- **Headings:** the level a section starts at, and what the page's header
  already shows.
- **An example:** one short section in the site's style with its texts, using
  the tokens and classes.

About a page of text.

## 5. icons.ts and adapter.ts

- **`icons.ts`:** the names `<Icon>` and the controls take; without it,
  compositions have no `<Icon>`. Nuxt's server loads it too: import only what
  Nitro resolves (a list, a JSON file, a module's runtime export).
- **`adapter.ts`:** `icon` renders a name (one element, 1em square, in
  `currentColor`); `controlIcons` for prev, next, close and handle; `styles` for
  the controls of `Slides`, `Dialog` and `Compare`, with selectors in
  `:where([data-bkc-control='close'])` so a composition's CSS outweighs them;
  `timeZone`; `texts` for the mechanics' texts in languages beyond English,
  German, French and Italian.

## 6. The loop

1. **Test sources from the site's real pages:** three to five sections, found in
   the content: titles that recur (opening hours, a project's current state),
   and pages where the paragraph types fit badly (a table used as a timeline,
   opening hours in three tables). With their real texts, images and links:
   generic sections (a hero, cards, tabs) test little of what editors need. As
   `.composition` files outside the app's folders, e.g. `compositions/`. Write
   them as the agent should: tokens and site classes only, each text by key and
   in one place.
2. **Compile them** with `--strict` (SKILL.md, "The check"). A warning names the
   token a raw value matches, or the tokens that exist when a `var(--text-base)`
   names none. Fix `tokens.ts` where it lacks the token or has a wrong
   `cssValue`.
3. **Ask the agent** in the editor for the same sections, briefed in plain
   words. Where its choice differs from the site, sharpen the text it chose by:
   the token's or class's `description`, or `site.md`. Not the brief.
4. Repeat 2 and 3.

**Done when** the test sources compile with `--strict` without warnings, and a
person has compared the agent's sections with the site's own in the browser, on
every site of a multi-site project (setup.md, "Several sites"). List what you
compared.

## When a change reaches stored compositions

| Change                                                                       | Stored compositions                                                                                          |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| A token's value (the theme's CSS, `propertyValue`), a frame, controls, icons | at once, when the page renders                                                                               |
| A token removed or renamed                                                   | their CSS keeps `var(--old)`, which then resolves to nothing: keep old names, or have the agent rewrite them |
| A class added to `classes`                                                   | only when compiled again: until then they have it renamed                                                    |
| A class removed from `classes`                                               | they keep its name, and the site's rule, until compiled again                                                |
| A `description`, `site.md`                                                   | only compositions the agent writes from then on                                                              |
