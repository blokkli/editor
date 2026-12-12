# The site's classes in compositions

## Context

Every composition restyles what the site already has. The compiler renames every
class with the composition's scope (`renameClasses` in
`runtime/server/compiler/index.ts`, `scopedClass` in `runtime/shared/css.ts`),
so `class="button"` never meets the site's `.button`. The guide tells the agent
so ("Your classes are your own", `CSS_RULES` in `runtime/agent/guide.ts`), and
sends it to style links and formatted text itself (`LINK_TEXT`: "style it as a
button or a link yourself"; `describeMarkupTexts`: "through the container's
class"; the sandbox's `site.md`: "give … its links their look through the
container's class").

The jubilee page shows the result: `jubilee-hero` (`.btn`, `.btn-solid`,
`.btn-outline`), `jubilee-join` (`.btn`, `.btn-light`, `.link`),
`jubilee-practical` (`.link`), `jubilee-programme` (`.inline-link`,
`.more-link`), and a markup text in `jubilee-then-now` would need its own link
rules. The site has `.button` (`is-secondary`, `is-on-dark`) and `.rich-text` in
`@layer components` of `sandbox/frontend/app/assets/css/main.css`.

## Decisions (the user, 2026-12-12)

- **The project describes its classes in words**: the purpose, the colours as
  tokens, the size, inline or block; only what matters (a link: its colour, that
  it's inline). The values are copied by hand.
  - Not chosen: the guide reads the classes' CSS from a file the site and the
    guide share (how a project defines its styles varies: a Tailwind config, a
    Vue component, anything); values measured from the rendered site; a module
    option for one class on markup texts; site components (`<Button>`); element
    roles styled by the site, as the controls are.
- **In `defineCompositionTokens`**, as a key `classes` next to `groups`: the
  same consumers as the tokens (the compiler, the guide), the same kind of fact
  (what the site's CSS gives a composition). Not chosen: a `classes.ts` with
  `defineCompositionClasses`; the names in the module options and the
  descriptions in `site.md`.
- **A tool that measures the rendered composition** (boxes, computed colours,
  contrast, at other widths): left out, a feature of its own (see "Seeing the
  result" in `README.md`). The options discussed: the canvas only; a copy of the
  wrapper at a composition width, in the editor; the page in a hidden iframe at
  a viewport width (the responsive preview's URL).

## Design

### The definition

`runtime/types.ts`:

```ts
export type CompositionClass = {
  /** What it's for and how it looks. The agent reads it. */
  description: string
  /** Classes that only go with this one (`is-secondary`), with theirs. */
  modifiers?: Record<string, string>
}

export type CompositionTokens = {
  // …
  /** The site's classes a composition may use, by name. */
  classes?: Record<string, CompositionClass>
}
```

A helper `siteClasses(tokens)` in `runtime/helpers/index.ts`, next to
`getTokenProperties` (it has only a type import; the renderer already imports
it): the listed classes with their modifiers, only names the markup takes
(`CLASS_PATTERN`, `shared/markup.ts:192`) and none starting with `bk-` (the
agent's view drops those, `agent/html.ts:35`). A Tailwind name like `md:flex`
can't be in markup, so the guide mustn't offer it. The build can't check the
names: the template imports the project's file, it doesn't run it. The type's
doc comment says which names work, and that the site's rules for them belong in
a cascade layer (below).

### The compiler

- `CompilerContext.siteClasses?: string[]` (`server/compiler/types.ts`), default
  none, as a `Set` once per compile. Not `classes`: `CssContext.classes`
  (`css.ts:161`) is the opposite, the markup's classes that get renamed. The
  compile route (`server/api/compile.ts`), the only production context (the
  bake's CLI posts to it), sets it from `siteClasses(tokens)`. The other
  contexts (`compile.spec.ts`, `agent.spec.ts`, `render.spec.ts`,
  `render.bench.ts`) stay as they are.
- `renameClasses(tree, scope, siteClasses)` (`index.ts:99`) keeps a listed name
  as written on every node (elements, placed paragraphs, components) and leaves
  it out of the set it returns: the CSS's `walkClasses` (`css.ts:470`) renames
  only that set, so `.button` in the composition's CSS stays `.button`, behind
  the scope's prefix (`[data-bkc="…"] .button`), in `:has()` and `:not()` too.
- **Two warnings**, both in `renameClasses`, where each node's names are at
  hand:
  - A modifier without its class on the same element (`is-on-dark` alone): the
    site's rule needs both (`.button.is-on-dark`, `main.css:228`).
  - A listed class on a panel (`collectPanelClasses`, `index.ts:123`): the
    module hides inactive panels with a rule of zero specificity
    (`shared/styles.ts:80`), which a site class outside a cascade layer that
    sets `display` outweighs; the panel would show. The existing warning
    (`css.ts:437-466`) only reads the composition's CSS.
- Unchanged: the renderer (it passes `node.class` on), the check of stored trees
  (`checkClass` takes any valid name), the signature, `withoutScope`,
  `cleanParagraphHtml`, the panel classes (collected before the renaming).
  Stored compositions keep their renamed classes until they're compiled again.
- The comments that say every class is renamed: `renameClasses`
  (`index.ts:95-98`), `scopedClass` (`shared/css.ts:118-122`), `css.ts:161` and
  `:467-469`, `get_composition_html/index.ts:48`; and the sandbox's
  `Paragraph/Link/Composition.vue:11-12` ("It has no style of its own").

### The cascade

The composition's CSS has no layer (`check.ts:442-475`), and neither have the
module's rules (zero specificity, `shared/styles.ts`). The sandbox's component
classes are in `@layer components` (`main.css:211`), `on-dark` in Tailwind's
utilities layer, so both kinds of rules win over them. That's the project's
choice, not the module's: a site class outside a layer outweighs the module's
rules and competes with the agent's by specificity. So:

- the type's doc comment recommends a layer for the listed classes;
- the module's guide says only "place them, don't restyle them";
- the sandbox's `site.md` says that the composition's rules win over the site's
  classes, so a rule like `.hero a { color: … }` reaches a `.button` inside.

### The guide (`runtime/agent/guide.ts`)

- **A section "The site's classes"** after the tokens, from `tokens.classes`:
  each name, its description, its modifiers with theirs. Left out when the
  project lists none.
- **Use them, place them, don't restyle them** (as `siteControlsText` says of
  the controls): for a button, a link or formatted text, a site class first;
  your CSS places it (margins, grid, order) but gives it no colours, sizes or
  shapes; for another look, a class of your own instead. A modifier goes with
  its class.
- **The texts that send the agent to style these itself**, written for both
  cases (with and without listed classes):
  - `CSS_RULES`: "Your classes are your own: a class of the site's with the same
    name (`.button`) doesn't reach your elements" → except the site's classes
    (below); the example becomes a name no site lists (`.card`);
  - `LINK_TEXT`: "style it as a button or a link yourself" → a site class
    (below), or your own;
  - `describeMarkupTexts`: "Style its elements through the container's class" →
    a site class on the container, or rules through its own class;
  - `DESIGN`: "Only tokens …" → and the site's classes for what they describe.

### The sandbox

- **`tokens.ts`**, `classes` (descriptions as drafts, values from `main.css`;
  `--spacing` is Tailwind's 0.25rem):
  - `button`: a call to action; solid red (`--color-primary`), white semibold
    text at the body size, at least 48 px high, 24 px side padding, square
    corners, dark red on hover; inline-flex, an icon and the label in a row.
    Modifiers: `is-secondary` (a 2 px ink outline, transparent, ink text; for a
    second action), `is-on-dark` (white with red text on a red or ink ground;
    with `is-secondary` a white outline and white text).
  - `link` (new, below): a text link; red, underlined, dark red on hover;
    inline, in the surrounding size and weight; white inside `on-dark`.
  - `rich-text`: the container of a markup text; a column, its blocks 16 px
    apart, links as `link`, lists with bullets or numbers, `<h2>`/`<h3>` in the
    site's heading sizes, a quote with a red line.
  - `on-dark`: on an element with an ink or red ground: inside it the ink, muted
    and line colours turn light and focus rings white; links of `link` and
    `rich-text` turn white. Its own text colour is still set by the composition.
- **`main.css`**: a class `link` in `@layer components`, the same rule as
  `.rich-text a` (one selector list, the `.on-dark &` variant included). The
  site has no class for a link outside formatted text: its components write
  utilities (`ArrowLink`, `SubPages`). `ArrowLink`'s arrow is a sprite icon, so
  no class for it: `jubilee-programme`'s `.more-link` stays its own.
- **`on-dark` on every page:** it's a Tailwind `@utility`, generated where the
  site's sources use it (they do: `PageFooter`). Made explicit with
  `@source inline("on-dark")` (Tailwind 4.3.5; check that 4.x has it).
- **`site.md`**: the example's `<ParagraphLink class="cta">` on the red hero
  becomes `class="button is-on-dark"`; "Elements start bare … give its links
  their look through the container's class" names `rich-text`; "On a dark or
  coloured ground, set `--focus-color`" names `on-dark`; new: the composition's
  rules win over the site's classes (they're in a layer).
- **The jubilee compositions** (`sandbox/drupal/content/compositions/`), then
  `ddev bake`:
  - `jubilee-hero`: `btn btn-solid` → `button`, `btn btn-outline` →
    `button is-secondary`; the `.btn*` rules go.
  - `jubilee-join`: `btn` → `button`, `btn btn-light` → `button is-on-dark` (the
    banner's ground is ink), `link` stays the name and loses its rule. The
    banner keeps `.banner .button { position: relative }`: placement, which
    keeps the button above `.banner-glow` (absolute, `inset: 0`), as
    `.btn-light` did.
  - `jubilee-practical`: `.link` loses its rule.
  - `jubilee-programme`: `inline-link` → `link`; `.more-link` stays.
  - `jubilee-then-now`: the markup text `text` (already in the working tree:
    `<div class="text" v-html="texts.text" />`, a German text with a link and a
    `<strong>`) gets `rich-text`; the `.text` and `.text a` rules written for it
    go (`.rich-text`'s column would lose to them).

## Tests

- **Unit, the compiler** (`server/compiler/compile.spec.ts`, next to "renames
  what is global on the page" and the `:has()` test at `:758`):
  - a listed class and a modifier stay as written on an element, a
    `<ParagraphLink>` and a component (`<Tab class="button">`);
  - mixed: `class="button cta"` → `button cta-<s>`;
  - the CSS: `.actions .button` → `.actions-<s> .button`, `.cta.button`,
    `.card:has(.button)`;
  - the two warnings (a modifier alone; a listed class on a panel), and the
    existing panel warning still names the agent's class.
- **Unit, the helper:** `siteClasses` keeps modifiers and drops `md:flex` and
  `bk-x`.
- **Unit, the guide** (`agent/agent.spec.ts`, `writeGuide`): the section with a
  class, its description and a modifier; without classes, no section and the
  texts without the exception.
- **Unit, the renderer** (`shared/render.spec.ts`): `writeCss` of a rule on a
  listed class still starts with the scope's prefix (`check.ts:444,464`).
- **E2E** (`features/agent/tools/composition*.test.ts`), the compile route's
  context end to end (the E2E site's `tokens.ts` is the sandbox's,
  `globalSetup.ts:31`; changing it rebakes the template):
  - a composition created through the tool with `class="button"` on a
    `<ParagraphLink>`: the link's class list holds `button` (while editing it
    also holds `bk-field-list-item`, `CompositionNodes/index.ts:182`), and its
    computed `min-height` is 48 px, so the site's CSS reaches it;
  - get_composition_html shows `button`;
  - edit_composition changes it to `button is-secondary`.
- **Nothing existing breaks** (the review checked): no unit context lists
  classes; no fixture uses `button`, `link`, `rich-text`, `on-dark` or the
  `is-*` names; the E2E tests assert only renamed classes that stay unlisted
  (`seeded.test.ts:63`, `composition.test.ts:131`).
- **Red checks:** without the exception in `renameClasses`, the unit test and
  the E2E test fail; without the modifier check, its warning test fails;
  restored, green.

## Verification

1. `bun run verify`.
2. E2E: `features/composition`, `features/agent/tools/composition*.test.ts`.
3. `ddev bake` (the dev site, source en): every composition compiles
   (`--strict`); the jubilee page over HTTP has `class="button"` and
   `class="… rich-text"` in its compositions.
4. For the user, in the browser: the jubilee page's buttons and links look like
   the site's; the then-now text's link is red and underlined; the agent's guide
   (`get_composition_guide`) lists the classes.

## As built (2026-12-12)

- **The helper is `getSiteClasses(tokens)`** (`runtime/helpers/index.ts`): the
  listed classes with only valid names, as a record; the compiler's
  `siteClasses` takes that record (descriptions included), and builds its
  names and each modifier's classes once per compile (`siteClassNames`).
- **Warnings:** `class "is-secondary" only works together with "button" on the
  same element.`; `class "rich-text" is the site's: on a <Tab>, its rules may
  show the panel while it's inactive. Put it on an element inside.`
- **The guide:** the section "The site's classes" after the tokens; the
  modifier example is the first class's first modifier; the texts with and
  without listed classes.
- **The sandbox:** `on-dark` replaces `--focus-color` in `site.md`'s example
  and on `jubilee-join`'s banner. `jubilee-then-now`'s markup text is
  `<div class="rich-text" v-html="texts.text" />`, without rules of its own.
- **The E2E test** is the last of `features/agent/tools/composition.test.ts`:
  an earlier test counts every placed paragraph on the page.
- **Verified:** the unit tests red without the exception in `renameClasses`
  (3 tests) and without the modifier warning (1), green restored; the E2E test
  red with the mutated compiler (`button-cb6el6u`), green restored;
  `bun run verify` 11/11; E2E `features/composition` and the agent's
  composition tools, 5 files, 40 tests; `ddev bake` compiled the 8
  compositions, the jubilee page stores `button`, `button is-secondary`,
  `button is-on-dark`, `on-dark`, `link` and `rich-text` unrenamed, and
  `config:status` is clean.

## Follow-up, not here

- `composition-definitions` imports the whole `tokens.ts` into the page's
  bundle: the labels, descriptions and `cssValue`s (and now the classes'
  descriptions) reach visitors, though only the guide and the compiler read
  them.
