# The Site's Files

Compositions should look like the rest of your site: its colours, spacing, type,
buttons and icons. The files in `blokkli/composition/` (next to your
`nuxt.config.ts`) tell the compiler and the agent what your site has. All of
them are optional.

| File          | What                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `tokens.ts`   | The frame around a composition, the design tokens and breakpoints its CSS may use, the site's classes |
| `site.md`     | The site's part of the agent's guide: its base styles, its place on the page, an example              |
| `icons.ts`    | The names of the icons `<Icon>` and the controls take                                                 |
| `adapter.ts`  | How icons render, the controls' look, the mechanics' texts, the time zone                             |
| `components/` | Components of your own, and replacements of blökkli's ([Components](/modules/composition/components)) |

A change to a token's value, a frame or the controls' look applies to every
stored composition at once: the page reads them when it renders. A change to the
list of site classes needs the compositions that use them to be compiled again.

## tokens.ts

```ts [blokkli/composition/tokens.ts]
import { defineCompositionTokens } from '#blokkli/composition/types'

export default defineCompositionTokens({
  // The frame around a composition, which the block's option `width` picks:
  // its content box per window width.
  frame: {
    option: 'width',
    widths: {
      // 1200 px at most, with a gutter of 16 px on each side, 32 px from a
      // 768 px window on.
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
  // For the agent's @container rules, from the smallest.
  breakpoints: {
    sm: { label: 'Small', minWidth: '30rem' },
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
          label: 'Ink',
          description: 'Text, rules and the dark ground.',
          cssValue: '#1e1c1b',
        },
        primary: {
          value: 'primary',
          label: 'Red',
          description: 'One accent per section, white text on it.',
          cssValue: '#a3212b',
        },
      },
    },
    space: {
      label: 'Spacing',
      kind: 'space',
      property: '--space-{name}',
      tokens: {
        sm: { value: 'sm', cssValue: '1rem' },
        md: { value: 'md', cssValue: { min: '1.5rem', max: '2.5rem' } },
      },
    },
  },
  // The site's classes a composition may use: their names stay as written.
  classes: {
    button: {
      description:
        'A call to action: solid red, white text, at least 48 px high. On a <ParagraphLink> or an <a href="#…">.',
      modifiers: {
        'is-secondary': 'Outlined, for a second action next to a button.',
      },
    },
  },
})
```

- **Groups** become custom properties: `property` names them (`--color-ink`),
  one pattern per group: tokens named another way (`--grid-gap` next to
  `--spacing-*`) get a group of their own. The agent's CSS uses those, not raw
  values. If your theme doesn't define a group's properties, `propertyValue`
  gives their value, and every composition defines them.
- **The properties must be in the compiled CSS,** not only in the theme's
  source: check the CSS your site serves. Tailwind v4 emits a theme variable
  only when something uses it (`@theme static` emits them all); a JS theme
  through `@config` inlines its values, so it needs `propertyValue`.
- **`kind`** (`color`, `space`, `text`, `font`) and a token's **`cssValue`** let
  the compiler warn when the agent writes a raw value that equals a token or
  comes close to one. A value that grows with the window is a range
  (`{ min, max }`).
- **`description`** is for the agent: say what a token is for, not only what it
  is.
- **`properties`** are the custom properties that come with a token, by their
  suffix: `{ 'line-height': '1.08' }` for `--text-h1--line-height`.
- **`frame`** is the frame around a composition: the container your composition
  block renders it in
  ([The composition block](/modules/composition/setup#_6-the-composition-block)).
  Placed images get their `sizes` from its width and the boxes the editor
  measures when the agent writes a composition; the agent gets its width on a
  phone, a tablet and a desktop.
  - **One frame** for every composition is `{ description, ranges }`. When
    editors pick the container with an option of the composition block (its own,
    or a global one, as radios), give one per value:
    `{ option, widths: { <value>: { description, ranges } } }`, and pass the
    value to the renderer. The editor's start check warns who writes
    compositions when the values and the entries don't match. A value without an
    entry gets the widest frame.
  - **`ranges`** is the frame's content box (its width less its
    `padding-inline`) from a window width on: `vw` percent of the window plus
    `px`. Add an entry wherever the container's CSS changes, its cap included. A
    container of 10 of 12 columns is `{ vw: 83.33, px: … }`; one at its
    `max-width` is `{ px: 1200 }`. Check each range by measuring the content box
    in the browser.
  - **`description`** is for the agent: what the frame is and how it looks.
  - Without `frame`, a composition is the whole window, up to 1920 px. A
    composition inside another block fills its column, narrower than its frame:
    its images are then too large, never blurry.
- **Site classes** keep their names in the compiled CSS, so your rules for them
  apply. Put those rules in a cascade layer (`@layer components { … }`): a
  composition's own rules then win over them. Only names that markup takes
  (`card-title`, not `md:flex`), none starting with `bk-`.
  - A Tailwind utility (`sr-only`, an `@utility`) is only generated when a
    scanned file names it, and compositions are stored in Drupal: add
    `@source '../../../blokkli/composition/tokens.ts';` (the path from your CSS
    file).
  - List your screen-reader-only class (`sr-only`, `visually-hidden`), for the
    label of an icon-only control or an empty table head. Without it, the agent
    writes that CSS into every composition.

## site.md

Markdown that becomes the site's part of the agent's guide, the text it reads
before it writes a composition. What the tokens can't say:

- the base styles: what elements look like before any CSS (a reset, a text
  colour, focus rings);
- where a composition sits on the page: in a content column, spaced from the
  sections around it, below the page's `<h1>`;
- an example in your site's style, with the texts it refers to.

## icons.ts

```ts [blokkli/composition/icons.ts]
import { defineCompositionIcons } from '#blokkli/composition/types'

export default defineCompositionIcons({
  names: ['arrow-left', 'arrow-right', 'close', 'download'],
})
```

The names `<Icon name="…">` and the controls take. Without this file,
compositions have no `<Icon>`.

The compile route on Nuxt's server loads this file too. Import only what Nitro
resolves: a list, a JSON file, a module's runtime export. An import it can't
resolve fails the server's build.

## adapter.ts

```ts [blokkli/composition/adapter.ts]
import { h } from 'vue'
import { defineCompositionAdapter } from '#blokkli/composition/runtime-adapter'
import SpriteSymbol from '~/components/SpriteSymbol.vue'
import slides from './controls/slides.css?inline'
import dialog from './controls/dialog.css?inline'

export default defineCompositionAdapter(() => ({
  // One element, 1em square, in currentColor.
  icon: (name) =>
    h(SpriteSymbol, {
      name,
      width: '1em',
      height: '1em',
      fill: 'currentColor',
    }),
  controlIcons: {
    prev: 'arrow-left',
    next: 'arrow-right',
    close: 'close',
  },
  styles: { Slides: slides, Dialog: dialog },
  timeZone: 'Europe/Zurich',
}))
```

| Option         | What                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `icon`         | How an icon renders, for `<Icon>` and the controls.                                                                                                            |
| `controlIcons` | The icon of each control (`prev`, `next`, `close`, `handle`). Without one, blökkli draws it in CSS.                                                            |
| `styles`       | The look of the controls of `Slides`, `Dialog` and `Compare`, in place of blökkli's neutral look: CSS, the same in every composition.                          |
| `texts`        | `(language) => texts`: the mechanics' texts (a slide's role, "Next slide", "Close") in languages beyond English, German, French and Italian, or other wording. |
| `timeZone`     | The site's time zone: a date a composition writes without an offset (`<Countdown to="2027-06-11T10:00">`) is in it. Without one, the visitor's.                |

The factory runs once per app, in Nuxt's context: composables like
`useAppConfig()` work.

### The controls' look

The controls carry `data-bkc-control` (`prev`, `next`, `dot`, `close`, `handle`,
and `dialog` on a `<dialog>` for its `::backdrop`). Put the selectors in
`:where()`, so that a composition's own CSS outweighs them:

```css [blokkli/composition/controls/dialog.css]
:where([data-bkc-control='dialog'])::backdrop {
  background: rgb(30 28 27 / 0.75);
}

:where([data-bkc-control='close']) {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 9999px;
  background: white;
}
```

The agent can opt a mechanic out of the site's controls (`<Slides unstyled>`)
and draw its own.
