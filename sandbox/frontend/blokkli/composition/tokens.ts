import { defineCompositionTokens } from '#blokkli/composition/types'

// The design tokens of the site (app/assets/css/main.css) that compositions
// may use. The agent's CSS uses them as custom properties (`property`): the
// theme's, or ones every composition defines (`propertyValue`, with the
// token's `value` for `{token}`). `cssValue` is what a token resolves to
// (main.css again): the compiler names the token a raw value equals or comes
// close to.
export default defineCompositionTokens({
  // The frame around a composition: the block's global option `width` picks
  // the container (app/utils/width.ts), as for images and texts. Its content
  // box per window width, from main.css: a gutter of 1rem on each side, 2rem
  // from md, 3rem from lg; container-wide is 75rem at most, container-content
  // leaves room for the detail page's sidebar (18rem, 24rem from xl, and 4rem
  // between) from lg.
  frame: {
    option: 'width',
    widths: {
      content: {
        description:
          'The text column, aligned with the text paragraphs. From 1024 px it leaves room on the right for the sidebar of detail pages.',
        ranges: {
          0: { vw: 100, px: -32 },
          768: { vw: 100, px: -64 },
          1024: { vw: 100, px: -448 },
          1280: { vw: 100, px: -544 },
          1296: { px: 752 },
        },
      },
      wide: {
        description: "The page's wide container, aligned with the header.",
        ranges: {
          0: { vw: 100, px: -32 },
          768: { vw: 100, px: -64 },
          1024: { vw: 100, px: -96 },
          1296: { px: 1200 },
        },
      },
      full: {
        description:
          'The whole window, edge to edge: no gutter. Keep text away from the edges yourself.',
        ranges: { 0: { vw: 100 } },
      },
    },
  },
  breakpoints: {
    sm: {
      label: 'Small',
      minWidth: '30rem',
      description: 'From 480 px',
    },
    md: {
      label: 'Medium',
      minWidth: '48rem',
      description: 'From 768 px',
    },
    lg: {
      label: 'Large',
      minWidth: '64rem',
      description: 'From 1024 px',
    },
  },
  groups: {
    color: {
      label: 'Colours',
      kind: 'color',
      property: '--color-{name}',
      tokens: {
        white: {
          value: 'white',
          label: 'White',
          cssValue: '#ffffff',
        },
        ink: {
          value: 'ink',
          label: 'Ink',
          description: 'Text, rules and the dark ground.',
          cssValue: '#1e1c1b',
        },
        muted: {
          value: 'muted',
          label: 'Muted',
          description: 'Secondary text.',
          cssValue: '#5c5652',
        },
        line: {
          value: 'line',
          label: 'Line',
          description: 'Borders and dividers.',
          cssValue: '#d9d4cf',
        },
        surface: {
          value: 'surface',
          label: 'Surface',
          description: 'A light ground for boxes and sections.',
          cssValue: '#f5f2ee',
        },
        primary: {
          value: 'primary',
          label: 'Red',
          description:
            'The red of the coat of arms, used sparingly: one accent per section, white text on it.',
          cssValue: '#a3212b',
        },
        'primary-dark': {
          value: 'primary-dark',
          label: 'Dark red',
          cssValue: '#7a1820',
        },
        'primary-light': {
          value: 'primary-light',
          label: 'Light red',
          description: 'A light, warm ground; ink text on it.',
          cssValue: '#f6e7e8',
        },
        info: {
          value: 'info',
          label: 'Blue',
          cssValue: '#1f5a8c',
        },
        'info-light': {
          value: 'info-light',
          label: 'Light blue',
          cssValue: '#e6eef6',
        },
        success: {
          value: 'success',
          label: 'Green',
          cssValue: '#2c6b3f',
        },
        'success-light': {
          value: 'success-light',
          label: 'Light green',
          cssValue: '#e5f0e8',
        },
        'warning-light': {
          value: 'warning-light',
          label: 'Light yellow',
          cssValue: '#fbf1dc',
        },
      },
    },
    space: {
      label: 'Spacing',
      kind: 'space',
      property: '--space-{name}',
      propertyValue: 'calc(var(--spacing) * {token})',
      tokens: {
        none: { value: '0', label: 'None', cssValue: '0' },
        xs: {
          value: '2',
          label: 'XS',
          description: '0.5 rem',
          cssValue: '0.5rem',
        },
        sm: { value: '4', label: 'S', description: '1 rem', cssValue: '1rem' },
        md: { value: '8', label: 'M', description: '2 rem', cssValue: '2rem' },
        lg: { value: '12', label: 'L', description: '3 rem', cssValue: '3rem' },
        xl: {
          value: '20',
          label: 'XL',
          description: '5 rem',
          cssValue: '5rem',
        },
        grid: {
          value: 'grid',
          label: 'Grid',
          description: 'The gap of the page grid; grows with the window.',
          propertyValue: 'var(--spacing-grid)',
          cssValue: { min: '1rem', max: '2rem' },
        },
        section: {
          value: 'section',
          label: 'Section',
          description: 'Between sections; grows with the window.',
          propertyValue: 'var(--spacing-section)',
          cssValue: { min: '2.5rem', max: '4rem' },
        },
      },
    },
    text: {
      label: 'Text sizes',
      kind: 'text',
      description:
        'Set the font size and its line height together. h1, h2 and lead are in the serif font on this site.',
      property: '--text-{name}',
      tokens: {
        // The ranges of the clamp()s, between a 375 and a 1440 px window.
        h1: {
          value: 'h1',
          label: 'H1',
          description: 'The page title size.',
          cssValue: { min: '2.125rem', max: '3.5rem' },
          properties: {
            'line-height': '1.08',
            'font-weight': '600',
            'letter-spacing': '-0.01em',
          },
        },
        h2: {
          value: 'h2',
          label: 'H2',
          description: 'Section headings.',
          cssValue: { min: '1.625rem', max: '2rem' },
          properties: { 'line-height': '1.2', 'font-weight': '600' },
        },
        h3: {
          value: 'h3',
          label: 'H3',
          cssValue: { min: '1.1875rem', max: '1.3125rem' },
          properties: { 'line-height': '1.3', 'font-weight': '700' },
        },
        lead: {
          value: 'lead',
          label: 'Lead',
          description: 'An introduction below a heading.',
          cssValue: { min: '1.1875rem', max: '1.375rem' },
          properties: { 'line-height': '1.5' },
        },
        body: {
          value: 'body',
          label: 'Body',
          cssValue: { min: '1.0625rem', max: '1.125rem' },
          properties: { 'line-height': '1.6' },
        },
        small: {
          value: 'small',
          label: 'Small',
          cssValue: '0.9375rem',
          properties: { 'line-height': '1.5' },
        },
        label: {
          value: 'label',
          label: 'Label',
          description: 'Eyebrows above headings, in uppercase.',
          cssValue: '0.875rem',
          properties: {
            'line-height': '1.3',
            'font-weight': '700',
            'letter-spacing': '0.08em',
          },
        },
      },
    },
    font: {
      label: 'Fonts',
      kind: 'font',
      property: '--font-{name}',
      tokens: {
        sans: {
          value: 'sans',
          label: 'Sans',
          description: 'Source Sans: texts, labels, small headings.',
          cssValue:
            "'Source Sans 3 Variable', 'Source Sans 3', 'Segoe UI', Helvetica, Arial, sans-serif",
        },
        serif: {
          value: 'serif',
          label: 'Serif',
          description: 'Source Serif: large headings and leads.',
          cssValue:
            "'Source Serif 4 Variable', 'Source Serif 4', Georgia, serif",
        },
      },
    },
  },
  // The site's classes a composition may use, described as the agent needs
  // them (main.css: @layer components; on-dark is a utility).
  classes: {
    button: {
      description:
        'A call to action, as everywhere on the site: solid red (`--color-primary`), white semibold text at the body size, at least 48 px high with 24 px of padding at the sides, square corners; dark red on hover. Inline: an icon and the label sit in a row, 8 px apart. On a `<ParagraphLink>` or an `<a href="#…">`.',
      modifiers: {
        'is-secondary':
          'Outlined: a 2 px ink border, transparent, ink text; the surface colour on hover. For a second action next to a button.',
        'is-on-dark':
          'For an ink or red ground: white, with red text. With `is-secondary`: a white outline and white text.',
      },
    },
    link: {
      description:
        'A text link: red (`--color-primary`), underlined, dark red on hover; in the size and weight of the text around it. Inline. White inside `on-dark`.',
    },
    'rich-text': {
      description:
        "The container of a markup text (`v-html`): its paragraphs, lists and quotes in a column, 16 px apart; links as `link`; lists with bullets or numbers; `<h2>` and `<h3>` in the site's heading sizes; a quote in the serif, set off by a red line.",
    },
    'on-dark': {
      description:
        "For an element with an ink or red ground: inside it, the ink, muted and line colours turn light, the focus rings white, and the links of `link` and `rich-text` white. The element's own text colour is still yours (`color: var(--color-white)`).",
    },
    'sr-only': {
      description:
        'Text only screen readers hear, hidden on the screen: the label of an icon-only control, an empty table head.',
    },
  },
})
