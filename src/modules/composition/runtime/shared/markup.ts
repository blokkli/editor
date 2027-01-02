// The rules of a composition's markup and CSS, for the compiler on Nuxt's
// server and the renderer's second check of the tree: one place for both. No
// imports outside this folder.

/**
 * The HTML elements a composition may use, each with the attributes it takes
 * on top of the global ones.
 */
export const ALLOWED_ELEMENTS: Record<string, string[]> = {
  section: [],
  div: [],
  header: [],
  footer: [],
  article: [],
  aside: [],
  h1: [],
  h2: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  p: [],
  span: [],
  strong: [],
  em: [],
  b: [],
  i: [],
  small: [],
  mark: [],
  sup: [],
  sub: [],
  abbr: [],
  br: [],
  hr: [],
  ul: [],
  ol: ['start', 'reversed'],
  li: [],
  dl: [],
  dt: [],
  dd: [],
  // Anchors only: every other link is a placed link paragraph.
  a: ['href'],
  figure: [],
  figcaption: [],
  blockquote: [],
  q: [],
  cite: [],
  time: ['datetime'],
  details: ['open', 'name'],
  summary: [],
  table: [],
  caption: [],
  thead: [],
  tbody: [],
  tfoot: [],
  tr: [],
  th: ['colspan', 'rowspan', 'scope'],
  td: ['colspan', 'rowspan'],
}

/**
 * Attributes every element takes. `class`, `id` and `style` are checked on
 * their own.
 */
export const GLOBAL_ATTRIBUTES = [
  'title',
  'lang',
  'dir',
  'hidden',
  'aria-label',
  'aria-hidden',
  'aria-current',
]

/**
 * The elements a trigger may hold: it renders inside a `<button>`, which only
 * takes phrasing content, and nothing interactive (no `<a>`).
 */
export const PHRASING_ELEMENTS = new Set([
  'span',
  'strong',
  'em',
  'b',
  'i',
  'small',
  'mark',
  'sup',
  'sub',
  'abbr',
  'br',
  'q',
  'cite',
  'time',
])

/**
 * The elements that take a markup text (`v-html="texts.intro"`) as their whole
 * content: those whose content is flow content, as the markup's.
 */
export const MARKUP_CONTAINERS = new Set([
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
])

/**
 * The elements no markup text may be inside, at any depth: they take only
 * phrasing content, or no interactive content. The browser's parser would
 * move a container out of them, and the page's hydration would fail.
 */
export const MARKUP_REFUSING_ELEMENTS = new Set([
  ...PHRASING_ELEMENTS,
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'dt',
  'a',
  'summary',
  'caption',
])

/**
 * The at-rules the CSS may use. `@editing` is blökkli's own: its rules apply
 * only while editing.
 */
export const ALLOWED_AT_RULES = [
  'media',
  'container',
  'supports',
  'keyframes',
  'starting-style',
  'editing',
]

/**
 * Functions the CSS may not use: they load something or read the page. Matched
 * after a vendor prefix is stripped (`-moz-element(` is `element(`).
 */
export const FORBIDDEN_FUNCTIONS = [
  'url',
  'image-set',
  'image',
  'cross-fade',
  'element',
  'src',
  'attr',
  'expression',
  'paint',
]

/** Selectors the CSS may not use: they leave the composition. */
export const FORBIDDEN_SELECTORS = [
  ':global',
  ':deep',
  ':slotted',
  '::v-deep',
  '::v-global',
  '::v-slotted',
  ':host',
  '>>>',
  '/deep/',
]

/**
 * Properties the CSS may not use: they run code (`behavior`, `-moz-binding`),
 * or name something that is one per page (two copies of a composition make
 * the browser skip the page's view transition).
 */
export const REFUSED_PROPERTIES = [
  'behavior',
  '-moz-binding',
  'view-transition-name',
  'view-transition-class',
]

/** An id: letters, digits, `-` and `_`, starting with a letter. */
export const ID_PATTERN = /^[a-z][\w-]*$/i

/** A class name that needs no escape in a selector. */
export const CLASS_PATTERN = /^-?[_a-z][\w-]*$/i

/** An anchor's `href`: a fragment with an id. */
export const FRAGMENT_PATTERN = /^#[a-z][\w-]*$/i

/**
 * Whether an id is the editor's or the app's: the editor teleports to ids
 * starting with `bk-` or `blokkli`, `useId()` makes `v-` and a digit, and the
 * app has its root and teleport ids. A composition's id would capture them.
 */
export function isReservedId(id: string, reservedIds: string[]): boolean {
  return (
    /^bk-/i.test(id) ||
    /^blokkli/i.test(id) ||
    /^v-\d/i.test(id) ||
    reservedIds.includes(id)
  )
}

/** The option of a placed paragraph that holds its key. */
export const CHILD_KEY_OPTION = 'bkCompositionKey'

/** What the lists of mechanics below read of a definition. */
type ComponentShape = {
  parent?: string
  inside?: string
  children?: string[]
  slots?: Record<string, { content: string }>
}

/**
 * The containers: the components another one goes inside, at any depth
 * (`Steps` for `Step`).
 */
export function containers(components: Record<string, ComponentShape>) {
  return new Set(
    Object.values(components)
      .map((definition) => definition.inside)
      .filter((tag): tag is string => !!tag && !!components[tag]),
  )
}

/**
 * The mechanics with a trigger of their own or children (`<Tabs>`): what
 * handles a click. For the messages about events and buttons.
 */
export function triggeringComponents(
  components: Record<string, ComponentShape>,
): string[] {
  return Object.entries(components)
    .filter(
      ([, definition]) =>
        !definition.parent &&
        !definition.inside &&
        (!!definition.children ||
          Object.values(definition.slots ?? {}).some(
            (slot) => slot.content === 'trigger',
          )),
    )
    .map(([tag]) => tag)
}

/**
 * The mechanics that hold state the agent styles: those that handle a click
 * (`<Tabs>`), and the containers (`<Steps>`), not the items inside them. For
 * the compiler's messages and the guide.
 */
export function statefulComponents(
  components: Record<string, ComponentShape>,
): string[] {
  const triggering = new Set(triggeringComponents(components))
  const inside = containers(components)
  return Object.keys(components).filter(
    (tag) => triggering.has(tag) || inside.has(tag),
  )
}

/**
 * Whether a component can stand in a trigger, inside a `<button>`: its root
 * is phrasing content (`<Icon>`'s `<svg>`, `<CountTo>`'s `<span>`), and it has
 * no trigger of its own.
 */
export function fitsInTrigger(definition: {
  root: string
  slots?: Record<string, { content: string }>
}): boolean {
  if (
    Object.values(definition.slots ?? {}).some(
      (slot) => slot.content === 'trigger',
    )
  ) {
    return false
  }
  return PHRASING_ELEMENTS.has(definition.root) || definition.root === 'svg'
}
