import { defineCompositionTokens } from '#blokkli/composition/types'

// The design tokens of the site (app/assets/css/main.css) that compositions
// may use. Each value is the suffix of the Tailwind utility: the prop decides
// the utility (bg-, text-, gap-, …). The agent's own CSS uses them as custom
// properties (`property`): the theme's, or ones every composition defines
// (`propertyValue`). `cssValue` is what a token resolves to (main.css again):
// the compiler names the token a raw value equals or comes close to.
export default defineCompositionTokens({
  // Breakpoints follow the composition's own width (container queries): a
  // composition in a narrow column stays narrow.
  rootClass: '@container',
  // How wide a composition is: the page's widest container (container-wide in
  // main.css), 75rem at most, less the gutters on both sides (1rem, 2rem from
  // md, 3rem from lg). For the sizes of its images.
  layout: {
    maxWidth: 1200,
    inset: [
      { from: 0, inset: 32 },
      { from: 768, inset: 64 },
      { from: 1024, inset: 96 },
    ],
  },
  breakpoints: {
    sm: {
      label: 'Small',
      variant: '@min-[30rem]',
      minWidth: '30rem',
      description: 'From 480 px',
    },
    md: {
      label: 'Medium',
      variant: '@min-[48rem]',
      minWidth: '48rem',
      description: 'From 768 px',
    },
    lg: {
      label: 'Large',
      variant: '@min-[64rem]',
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
          swatch: 'var(--color-white)',
          cssValue: '#ffffff',
        },
        ink: {
          value: 'ink',
          label: 'Ink',
          description: 'Text, rules and the dark ground.',
          swatch: 'var(--color-ink)',
          cssValue: '#1e1c1b',
        },
        muted: {
          value: 'muted',
          label: 'Muted',
          description: 'Secondary text.',
          swatch: 'var(--color-muted)',
          cssValue: '#5c5652',
        },
        line: {
          value: 'line',
          label: 'Line',
          description: 'Borders and dividers.',
          swatch: 'var(--color-line)',
          cssValue: '#d9d4cf',
        },
        surface: {
          value: 'surface',
          label: 'Surface',
          description: 'A light ground for boxes and sections.',
          swatch: 'var(--color-surface)',
          cssValue: '#f5f2ee',
        },
        primary: {
          value: 'primary',
          label: 'Red',
          description:
            'The red of the coat of arms, used sparingly: one accent per section, white text on it.',
          swatch: 'var(--color-primary)',
          cssValue: '#a3212b',
        },
        'primary-dark': {
          value: 'primary-dark',
          label: 'Dark red',
          swatch: 'var(--color-primary-dark)',
          cssValue: '#7a1820',
        },
        'primary-light': {
          value: 'primary-light',
          label: 'Light red',
          description: 'A light, warm ground; ink text on it.',
          swatch: 'var(--color-primary-light)',
          cssValue: '#f6e7e8',
        },
        info: {
          value: 'info',
          label: 'Blue',
          swatch: 'var(--color-info)',
          cssValue: '#1f5a8c',
        },
        'info-light': {
          value: 'info-light',
          label: 'Light blue',
          swatch: 'var(--color-info-light)',
          cssValue: '#e6eef6',
        },
        success: {
          value: 'success',
          label: 'Green',
          swatch: 'var(--color-success)',
          cssValue: '#2c6b3f',
        },
        'success-light': {
          value: 'success-light',
          label: 'Light green',
          swatch: 'var(--color-success-light)',
          cssValue: '#e5f0e8',
        },
        'warning-light': {
          value: 'warning-light',
          label: 'Light yellow',
          swatch: 'var(--color-warning-light)',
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
})
