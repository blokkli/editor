# Compositions: bespoke sections the agent builds

A composition is a paragraph like any other, whose content is markup the agent
writes (HTML elements, a few primitives and mechanics, the placed paragraphs)
with its own CSS and the project's design tokens. It's for one-off sections, a
campaign hero or the landing page of a marketing campaign, that no paragraph
type was made for. The agent builds them; for now, nothing in them is edited by
hand (see "The agent composes, the editor adjusts").

This is an exploration. The POC exists to try things out: no tests, no code
quality, nothing committed. How it becomes the feature: `implementation.md`. The
guide the model tests checked, and their briefs: `model-test/`.

## Decisions

- **The agent composes, the editor adjusts** (the user, 2026-11-14). Building a
  complex section by hand is painful in any tool. The editor is for small
  changes to an existing composition, so the agent's format and tools come
  first.
  - **For now the editor doesn't adjust either** (the user, 2026-11-23, second
    review, finding 5): plain texts, structure and CSS change only through the
    agent, for users with "write compositions"; the overlay only shows the
    source. On the canvas, only the placed paragraphs (images, links) are
    edited. Editing by hand isn't needed for now. Not chosen: plain texts edited
    on the canvas and re-signed through the route (with the permission, or for
    anyone who can edit the page, with a token for texts only); the source
    editable for permission holders; a text-only agent tool without the
    permission.
    - **Texts: decided in `texts.md`** (the user, 2026-12-10, not built yet).
      Texts move into a translatable key-value field, and editors and
      translators edit them like any field: on the canvas and in the overlay,
      which lists them above the read-only source. Structure and CSS stay the
      agent's.
- **A composition is one paragraph among the others**, a one-off section, not a
  reusable component.
- **Primitives:** blökkli ships the layout primitives, and projects register
  their own with the same API. (The layout primitives go on 2026-11-23: see "No
  layout primitives".) The POC defines them all in the sandbox.
- **Primitives and plain HTML** (the user, 2026-11-14): the agent may use the
  primitives (box, stack, grid, heading, text, …) for consistency, and plain
  HTML elements with its own CSS when it needs something they don't offer.
  Components that do something (icon, behaviours) are only components; images
  and anything else with data of its own are child paragraphs (below). The style
  guide says when a primitive is the better choice. (Box, stack, grid, heading
  and text are gone: see "No layout primitives" and "Plain text in the markup".)
- **The agent writes markup that looks like a Vue SFC** (the user, 2026-11-14):
  tags, attributes, and a `<style>` block. Lowercase tags are HTML elements;
  capitalised ones are primitives and mechanics (attributes are their props) or
  placed paragraphs (attributes are their fields); classes are the agent's own:

  ```vue
  <div class="hero">
    <h2 class="title">Swim in the Aare this summer</h2>
    <ParagraphLink key="baden" link="entity:node/123">Find a bathing spot</ParagraphLink>
  </div>

  <style>
  .hero {
    background: var(--color-primary);
    color: var(--color-white);
    padding: calc(var(--spacing) * 8) calc(var(--spacing) * 4);
  }
  @container (min-width: 48rem) {
    .hero {
      padding-block: calc(var(--spacing) * 20);
    }
  }
  @keyframes rise {
    from {
      opacity: 0;
      translate: 0 2rem;
    }
  }
  .title {
    animation: rise linear both;
    animation-timeline: view();
    animation-range: entry 0% cover 30%;
  }
  </style>
  ```

  Why markup and not JSON: models write worse code wrapped in JSON
  ([Aider, 2024](https://aider.chat/2024/08/14/code-in-json.html)), and HTML,
  Vue and CSS are what they have seen most. Vue's own template parser
  (`@vue/compiler-dom`'s `parse()`) reads this format, directives included.

- **Styling is CSS only, with the tokens as CSS variables** (the user,
  2026-11-14): maximum flexibility. The agent gets a style guide (the tokens,
  what each is for, the breakpoints) and writes the composition's `<style>`
  block. No Tailwind classes from the agent: classes the site's build never saw
  have no CSS, so free Tailwind classes would need a compiler at runtime or an
  allowlist built into the site's CSS. The primitives' props still map to
  classes, but those are a fixed set the build generates.
  - **The site's classes** (the user, 2026-12-12; `site-classes.md`): the
    project lists classes of its own in `defineCompositionTokens` (`classes`,
    with a description for the agent and modifiers); the compiler leaves them
    unrenamed, so a composition's buttons, links and formatted text look like
    the site's instead of copies of it.
- **Storage, the direction** (the user, 2026-11-14; the placeholders were
  replaced by child paragraphs on 2026-11-15, see "Texts are child paragraphs"):
  the structure is stored once for all languages, with placeholders for its
  texts. The texts go next to it, later in a translatable key-value field on the
  paragraph (the key is the placeholder), where Drupal can sanitise, filter,
  index and translate them like any field. That gives symmetric translations:
  one structure, content per language. The agent never sees placeholders: the
  tool fills in the content of the current language when the agent reads, and
  takes it out again, by the part's id, when it writes.
- **Components with data of their own are child paragraphs** (the user,
  2026-11-14): the composition paragraph gets one flat paragraphs field, and the
  markup marks where each child goes:

  ```vue
  <ParagraphImage
    key="hero-image"
    class="hero-media"
    media="42"
    :image-style="heroImage"
  />
  ```

  The tag is the promoted type's with `Paragraph` in front (`image` →
  `<ParagraphImage>`, `link` → `<ParagraphLink>`; the user, 2026-11-24), so a
  placed paragraph never looks like a primitive or a mechanic (`<Icon>`,
  `<Tabs>`); a project's primitive can't be named `Paragraph…`. `key` is the
  child's key (see "Ids are plain HTML; placed paragraphs have a `key`"), and
  the other attributes are its fields (`media` for `field_media`): the tool sets
  them on the child and takes them out of the source.

  The child is a paragraph of the project's own types (image, link, video,
  chart, …), so all of it comes from the project: its fragments (rokka), link
  fields (aliases per language, the access check), entity usage, cache tags,
  translations of its fields, the agent's tools (`search_media`,
  `replace_media_field`, `update_text_fields`) and the editor's (inline editing,
  dropping media on its field). Links and media aren't translatable, and
  paragraphs keep them that way.
  - **The child carries its key** in an option of its own. UUIDs change on every
    copy (duplicate, paste, templates, transfer, detaching from the library,
    cloning the node); options are copied along. Layout Paragraphs does the same
    with `parent_uuid` and `region` in each child's behaviour settings, and its
    issue queue shows what remapping UUIDs costs (from memory).
  - **One mutation** creates a composition with its children: `addNewBlocks`
    takes nested children with their values and options
    (`src/runtime/editor/events/index.ts`).

- **A paragraph type is promoted by a component for compositions** (the user,
  2026-11-14): `defineBlokkli({ renderFor: { parentBundle: 'composition' } })`,
  which blökkli already supports. That component fills the cell it gets, with no
  outer spacing. The build knows which types have one; the guide lists them for
  the agent.
- **The composition module renders and registers its children itself** (the
  user, 2026-11-14), not a new mode of `BlokkliField`. The editor only treats
  what one of its field renderers registered as a block: the list
  (`DraggableList`) or the pager's slot (`PagerList/SlotItem`), with
  `dom.registerField` and `useBlockRegistration`. The composition does the same,
  for each child where the markup puts it. Core gets a flag in the registered
  field's data, like `isPager`: no drop slots and no add buttons around the
  field's blocks. They assume the blocks are the field element's children, in
  order (`dragging-overlay/Renderer`, `field.element.children`).
- **The children stay where the markup puts them** (the user, 2026-11-15, option
  A of three). Editors edit a child's content in place (its media, its edit
  form, its options), but can't move it, remove it, duplicate it, convert it or
  make it reusable; nothing is added to the composition's field. Only the source
  changes the structure, through the agent or the options overlay. As
  Gutenberg's `templateLock: 'contentOnly'`. Not chosen: open places (a tag
  without its paragraph becomes a drop target, so a child dragged out can come
  back, with `defineDropAreas`) and swapping two children of a type by
  exchanging their keys. Either can come later on top of this.
- **Texts are child paragraphs** (replaced on 2026-11-23 by "Plain text in the
  markup, not translatable for now": `<Title>` and `<Text>` go, and the title
  and text types are no longer promoted) (the user's idea, 2026-11-14; chosen
  2026-11-15 over placeholders in a key-value field and over texts edited in the
  source, which has no translations): projects promote their title and text
  types, and every text is a child, which replaces the placeholders. The
  structure holds no text; primitives only show texts from the project's own
  translations. The `Heading` and `Text` primitives go (the user, 2026-11-15):
  their text is a prop, which would stay in the source, untranslated.
  - Why: the key-value field would rebuild what paragraphs have. It's a custom
    field type; blökkli's inline editing works on a whole field, not one item of
    a multi-value field; the translation tools (outdated flags, auto-translate,
    the translate dialog, the CSV export) work on paragraph fields; the
    sandbox's search collects paragraphs' text fields by field type
    (`blokkli_playground/.../ParagraphsText.php`), never an option. A
    translatable multi-value field also has its items per language, so a key can
    be missing in one.
  - The agent marks each text with the promoted type's tag (the user,
    2026-11-15, option A of three; not chosen: headings and paragraphs becoming
    children by their element, or every element that holds text):

    <!-- prettier-ignore -->
    ```html
    <Title id="title" as="h2" class="title">Baden in der Aare</Title>
    <Text id="lead" class="lead"><p>Vier neue Badestellen …</p></Text>
    ```

    The content between the tags is the child's field: plain text for a title
    (`field_title`, 255 characters), the field's HTML for a text (`field_text`,
    `basic_html`, always block level, so a text can't be a `<p>`). `as` is the
    element a title renders. Text anywhere else is refused, so every text is
    translatable. The tool takes the content out of the stored source and puts
    it back when the agent reads. Moving, wrapping and restyling parts only
    change the source; a changed text sets its child's field; a new tag creates
    a child, a removed one deletes it.

  - No box around a child (the user, 2026-11-15, option B of three; not chosen:
    a box for images only, or for every child): the root of a component for
    compositions is the element the markup placed. Its class and
    `data-bkc-child` pass through `BlokkliItem` to that root (the scope
    attribute too, until "Scoped by a prefix" replaces it); an image's ratio
    doesn't (see "`ratio` only chooses the image" below).
    `useCompositionChild()` gives `{ key, placement, as }`. Every such component
    needs a single root; a child whose paragraph is missing renders nothing.

  - Translations work as on every blökkli page: the paragraphs field isn't
    translatable, the children's text fields are, the structure is shared. In
    translating mode the tool accepts only text changes.
  - Costs: about 16 children for the first sample; every eyebrow and label
    wrapped in a tag; a block outline on every stat label while editing; a
    heading with emphasis needs a promoted type with a restricted format (the
    title field is plain). The composition's CSS reaches inside a rich text
    since "Scoped by a prefix" (2026-11-22); before, only inherited properties
    did.
  - Risk, as it was with placeholders: an edit that drops a part's id makes its
    text look new, and it loses its translations. The tool could keep an id when
    a removed part and an added one have the same text, or refuse an edit that
    drops an id with translations behind it.

- **Image sizes: the agent states each image's share and ratio per breakpoint**
  (the user, 2026-11-14):
  `{ width: { base: '100%', md: '50%' }, ratio: '4/3', priority: true }`. The
  project states the composition's width for a window width (e.g.
  `min(100vw - 2rem, 80rem)`); the module turns the container breakpoints into
  window ranges and passes the promoted component a placement per project
  viewport: the largest width in pixels, and the ratio. The component builds its
  image style from that: with rokka,
  `defineImageStyle({ type: 'sizes', aspectRatio, sizes })` at runtime
  ([@rokka-io/nuxt](https://npmjs.com/package/@rokka-io/nuxt)); the sandbox
  picks the nearest of its Drupal image styles. Why:
  - only the agent knows how wide a cell is: it wrote the grid, and nothing
    reads a width out of free CSS;
  - `sizes` and `<picture>`'s `media` only know the window, the composition's
    breakpoints are container queries;
  - `sizes="auto"` (lazy images only) is in Chrome 126 and Firefox 150, not in
    Safari, 27.3 Technology Preview included
    ([caniuse](https://caniuse.com/wf-sizes-auto));
  - measuring on the client leaves server-rendered heroes without an image until
    hydration.

  A wrong share costs bytes or sharpness. The editor could compare an image's
  displayed width with its source's after rendering (an analyzer).
  - **`ratio` only chooses the image; the CSS sizes the box** (the user,
    2026-11-24, after the first model test). `ratio` is one value, the crop the
    site loads; nothing in the markup gets an `aspect-ratio` from it.
    - The image covers its root (`object-fit: cover`, at the media's focal
      point) and carries the crop's `width` and `height`. In a box without a
      height it shows at that ratio, its space reserved before it loads; in a
      box the CSS sizes (a grid row, an `aspect-ratio`, a height) it's cropped
      to the box.
    - The guide says to match the ratio to the box's shape. A wrong one crops
      more or costs sharpness, like a wrong share. Without `ratio`, the media's
      own ratio.
    - Why: in the test's mosaic (rows of 230px, a photo two columns wide) the
      CSS already sized the box. A grid item with an `aspect-ratio` isn't
      stretched to its row (`align-self: normal` sizes a box with a preferred
      aspect ratio like a block), so the tile would have had the ratio's height
      and the mosaic gaps; the box would be sized in two places.
    - Not chosen: the root's `aspect-ratio` from `ratio`, and the image covering
      it only then (the POC).

- **Structured values: Vue bindings with literals, and constants in
  `<script setup>`** (the user, 2026-11-14):

  ```vue
  <script setup>
  const cardImage = { ratio: '4/3', width: { base: '100%', md: '33%' } }
  </script>

  <ParagraphImage key="card-1" media="42" :image-style="cardImage" />
  <ParagraphImage
    key="card-2"
    media="43"
    :image-style="{ ratio: '1/1', priority: true }"
  />
  ```

  - The block allows only `const name = <literal>` (objects, arrays, strings,
    numbers, booleans); functions, imports and calls are refused, with the line.
    A binding takes a constant's name or an inline literal. The compiler swaps
    names for values, so the tree the renderer gets is the same, and the block
    never reaches the browser.
  - Why: it's what every SFC does, so the agent knows it; shared values are
    stated once. JSON in an attribute clashes with the attribute's quotes, and a
    free data block (`$data.x`) is invented and invites texts into the
    structure.
  - Bindings on text props are allowed since 2026-11-23 (see "Plain text in the
    markup").
  - A value per breakpoint inside an object is `{ base, md }`, the shape the
    compiler stores. `md:gap="lg"` stays for flat primitive props; merging the
    two waits until we see which one the agent gets wrong.
  - A structured prop declares its shape as a schema: the check validates the
    value and names the path (`image.width.md: expected a percentage`), the
    guide describes it, and the build can export it next to the options schema
    that Drupal already validates against (`blokkli-options-schema.json`).
  - The check needs a JavaScript parser: `@babel/parser`, which
    `@vue/compiler-core` already depends on, in the compiler on Nuxt's server.
  - Extended on 2026-11-22 to real JavaScript, run once when written; back to
    constants on 2026-11-23; loops removed on 2026-11-24. See "No loops, and
    values without evaluation".

- **One mutation per change, with the composition's whole state** (the user,
  2026-11-14): the source, and every child with its UUID, type, key and field
  values. Drupal matches the children by UUID: sets fields on those that exist,
  creates the new ones, deletes the missing ones. No parsing in the mutation;
  the check runs on output. The UUIDs come from the client, so a child keeps its
  UUID across iterations. The tool reads the current state before it writes, so
  inline edits made in between are part of it.
  - Why it matters: every request in the editor replays all mutations from the
    stored host (`ParagraphsBlokkliEditState::getMutatedState()` →
    `executeMutations()`), so a mutation's cost is paid on every later request.
  - Measured locally (2026-11-14, a fast idle machine, so a lower bound):
    creating 800 title or text paragraphs in memory 80 ms, setting a field on
    them about 1 ms, replaying the front page's edit state with one mutation 107
    ms. Not measured: a mutation plugin's proxies and bookkeeping, the
    validation of the extra paragraphs. To measure on real hardware before
    relying on it.
  - Later, in blökkli's edit state: a later state of the same composition
    contains everything an earlier one set, so in an unbroken run of composition
    mutations only the last needs replaying. Only within a run: a mutation in
    between (an inline edit of a child) may need a child that an earlier
    composition mutation created. Undo still works: going back replays up to the
    previous entry, the last of its run.
  - Each mutation also carries `compiled` and the source beside it: accepted
    (the user, 2026-11-23, review finding 19; since 2026-12-04 the output is
    compact and the source an argument of its own). There are no loops (second
    review, finding 11). Not chosen: mutations with only the source, the edit
    state keeping the last `compiled` per composition.
- **Breakpoints are container queries:** a composition adapts to its own width,
  not the window's.
- **Saving in the editor:** like the action bar's options, changes stay local
  and are stored on blur or when the part is deselected, never while typing (the
  user, 2026-11-14). Nothing in a composition is edited by hand for now (see
  "For now the editor doesn't adjust either"); this applies to the placed
  paragraphs.
- **Interactivity: mechanics and CSS, no expression language** (the user,
  2026-11-23, review finding 20). No code that the agent or an editor wrote runs
  on the page, and nothing in a composition is evaluated when rendered. What the
  mechanics don't cover waits for a new mechanic, ours or a project's,
  registered under the same contract (see "Headless mechanics" under
  "Interactivity"). Before: an expression language in Vue's syntax (option B
  under "Interactivity", the user, 2026-11-14), with functions that blökkli and
  the project register; narrowed on 2026-11-22 to "mechanics first, the
  expression language for what they leave". Not chosen: keeping it as a later
  option (an evaluator of ours in the browser, with the escape risk of review
  finding 4).
- **Much of the interactivity is CSS** (the user, 2026-11-14): keyframes,
  scroll-driven animations, transitions. Safe once it's confined: see "CSS"
  under "Open".
- **Checked on output, by Drupal** (the user leans that way, 2026-11-14):
  nothing stored is trusted. With CSS only, no compiler is needed, so Drupal can
  do all of it. Replaced on 2026-11-22 by the next point.
- **Compiled when written, signed, verified when rendered** (the user,
  2026-11-22). The POC's renderer asked the compile route for each composition
  on every render: nine requests for the test page, the same source compiled
  every time.
  - **Writing:** the agent's tools send the source to the compile route on
    Nuxt's server, only when they write. It compiles, checks and scopes as now,
    adds a format version and signs the output with a private key (ECDSA P-256).
    It signs any source: the signature only says that our compiler made the
    output, and that output is safe whatever went in.
  - **Limits:** a size limit on the source, which without loops also bounds the
    number of elements (second review, finding 11). Before: at most 1000
    elements after repeating (the user, 2026-11-23, review finding 4:
    `v-for="i in 100000"` costs nothing to store but would put 100,000 elements
    on every page view).
  - **Only for editors who may write compositions** (the user, 2026-11-23,
    review finding 4): the route takes a token from the backend, an HMAC valid
    for five minutes, as the agent's WebSocket does. A hole in the CSS check
    (which the renderer can't check again) can then only be signed by such an
    editor. Not chosen: a public route (a rate limit by IP doesn't work behind a
    proxy: every request comes from 127.0.0.1).
    - **One token for the agent, compositions and later uses:** a single adapter
      method and a single Drupal mutation replace `getAgentAuthToken` /
      `paragraphsBlokkliAgentToken`.
    - **A permission of its own for compositions** (the user, 2026-11-23), e.g.
      "write compositions", which the backend checks before it issues a token
      for the purpose `composition`. A role can use the agent for texts and
      translations without building compositions (in the sandbox perhaps not the
      restricted editor, who can't add sections). Only the agent's tools and
      "compile again" (see "Rendering") compile and sign, both with the
      permission (the overlay only shows the source, review finding 15);
      copying, the library, templates and imports carry the signed output along.
      The editor knows whether the user has it and leaves the composition tools
      out of the agent's list otherwise, so the agent doesn't offer what it
      can't do. Not chosen: the agent's permission (compositions only per
      project, by turning the module off); access to the paragraph type (needs
      `paragraphs_type_permissions`, otherwise the same as editing the page).
    - **One token per purpose** (the user, 2026-11-23):
      `getAuthToken('composition')`. The purpose is in the signed part
      (`<timestamp>:<nonce>:<purpose>:<hmac>`) and each route checks its own:
      without it, a token for compositions would open the agent's WebSocket,
      which spends the server's API key. The backend checks the one permission;
      a leaked token opens one thing. Not chosen: one token with every purpose
      the user has. Today's `validateToken` ignores extra fields, so the purpose
      check has to land with the new format (second review).
    - **Replaced outright** (the user, 2026-11-23), though `getAgentAuthToken`
      and `paragraphsBlokkliAgentToken` are released (alpha.73,
      `docs/modules/agent/`): other adapters and older Drupal modules break.
  - **Storage:** `{ compiled, signature, kid }` in the option. `compiled` is a
    string (the version, the scope, the tree and the CSS as rules): Drupal
    decodes and encodes the option's JSON, and only a string keeps the signed
    bytes as they were. Every page view loads it, so it's short (the user,
    2026-12-04, after measuring the jubilee page: 124 KB of GraphQL for seven
    compositions, a blocker):
    - the tree as arrays (`[tag, attrs?, ...children]`, `['#key', bundle]`,
      `['@Name', props, slots]`) and the CSS as `[selector, 'prop:value;…']`,
      decoded back into nodes when read (`shared/compact.ts`, `readCompiled`);
    - the selectors without the scope's prefix: the renderer writes
      `[data-bkc="<scope>"] ` before each part, so every part is scoped by
      construction, and the scope must look like one the compiler writes. Class
      names, keyframes, counters and anchors keep the scope in their names:
      adding them when rendering would save ~10% more, but needs a selector
      rewriter in the browser;
    - not chosen: the signed object unnested, verified over a canonical
      `JSON.stringify` (−15% raw, −2.5% gzipped): any PHP that decodes and
      encodes options (`{}` becomes `[]`) would invalidate every composition.
      The jubilee page's compositions went from 124,379 to 40,596 bytes of
      GraphQL (18,764 to 10,757 gzipped).
  - **The source is stored beside the output, paired by its scope** (the user,
    2026-12-04; replaces "The source is signed with its output", review finding
    6, of 2026-11-23). Only the editor reads the source (the agent's tools, the
    source view), and it was a third of every page's data. It's a behavior
    setting of its own on the paragraph (`paragraphs_blokkli_composition` →
    `source`), which the page queries and the editor's options don't return; the
    editor loads it from the edit state (`compositionSource`), for who may edit
    the page. Every copy of a paragraph carries it (duplicate, library,
    templates, transfer, publish).
    - **Pairing:** the scope is FNV-1a of the stored source (`scopeOf`) and is
      in the signed output, so the editor checks that a source belongs to the
      output it reads. A source that doesn't is refused, and the agent writes
      the composition anew. The hash isn't a security boundary: the source isn't
      rendered, and only the composition mutations write it
      (`update_composition`, `add_composition`; `update_behavior_setting`
      refuses its key).
    - Drupal still sees an opaque string for the output, so the plain texts
      aren't in its search, nor the links in its entity usage (the user,
      2026-11-23, second review, finding 7: accepted until translatable texts
      put them in a field; see "Plain text in the markup").
  - **Rendering:** the renderer verifies the signature with the public key
    (WebCrypto, in Node and in every browser), parses the output and renders it:
    no request, no compiler. An output whose signature no key verifies renders
    nothing, one signed with a revoked key only its tree (see "Nothing stored
    goes blank"); the editor offers to compile both again from the source.
    - **Compiling again is the permitted editor's own act** (the user,
      2026-11-23, second review, finding 3). With a wrong signature the source
      isn't authenticated: anyone who can write the option can put one there,
      and whoever compiles it again signs it as theirs. Accepted: the compiler
      checks it as any source and the renderer checks the tree again, so it only
      matters through a hole in the CSS check. Not chosen: compiling again only
      what verifies (a wrong signature rebuilt by the agent as a new
      composition); an explicit "Sign as mine" for a wrong signature, the tools
      refusing it until then.
  - **The project's definitions stay out of the signed output** (the user,
    2026-11-23, review finding 16): the tokens' custom properties are one rule
    from the current definitions, once per page; images store the agent's intent
    (`:image-style`: share and ratio), and the renderer computes their sizes
    from the current layout. A changed colour, spacing or layout applies at
    once, without compiling again. The POC bakes both in (`getTokenProperties`,
    `computePlacement`). Props are checked against the current definitions when
    rendering (see below). The containment and the reduced-motion rule are the
    same for every composition, so they're the module's own rules too: the
    signed CSS is the agent's. Not chosen: baking them in and compiling every
    stored composition again when the definitions change (a command that fetches
    them all through the adapter, compiles and writes them back with a
    privileged token); stale until the next edit.
  - **A version range:** an output newer than the renderer knows (a tab or a
    single-page app from before a deploy) renders nothing, and the editor says
    to reload the page (review finding 16). Older ones are converted when read.
  - **Nothing stored goes blank** (the user, 2026-11-23, second review, finding
    4). A minimum version would blank every composition at once (every node, old
    revision, library item and template), each back only when someone compiles
    it again. Its three causes are handled one by one instead:
    - **A changed format:** the renderer reads every version the compiler ever
      wrote and converts old ones when it reads them, a pure function from old
      to new (our own code, so no new signature). The minimum version is never
      raised for the format.
    - **A hole in the compiler's check:** the fix also lands in the renderer, as
      a check that drops what the hole let through, not the composition. The
      tree's second check (below) gets one more entry. The CSS is stored as
      rules, not as one string: each rule's selector and its declarations
      (property and value), inside their at-rules. The renderer writes the CSS
      from them and can leave out one declaration or one rule. The compiler
      normalises the output (no comments, no escapes, fixed whitespace), so
      string checks hold: a value containing `-moz-element(`, a selector that
      doesn't start with the scope and a space. A minimum version only for a
      hole that can't be closed this way. Costs: the renderer collects a small
      denylist on top of the compiler's allowlist (not chosen only as the main
      check, see below); the signed output grows a little.
    - **The key:** a routine replacement keeps the old public key in the
      renderer's list. A leaked key goes into a list of revoked keys: an output
      it signed renders its tree, without the CSS, until compiled again. The
      renderer checks the tree again so that a leaked key can't put a script on
      a page, so the signature adds nothing to it. Unstyled, not blank. A
      signature no key verifies still renders nothing (finding 3: anyone who can
      write the option can store one).
    - Still blank: an output newer than the renderer, until the page is
      reloaded.
    - Not chosen: compiling again when rendering (outputs older than a minimum:
      the compiler on the render path, a request from the SPA and the editor); a
      batch command for admins (every composition through the adapter, written
      back in every revision, outside edit states); compiling again one by one.
  - **Seeded content is signed before the seed** (the user, 2026-11-23, second
    review, finding 4). Every developer, CI and the hosted instance has its own
    key (`.env.web`), so the content holds sources (`content/compositions/`).
    `ddev bake` (and `bake-e2e`) compiles them and signs them with the
    environment's key, then hands them to `blokkli-playground:seed`; a source
    that doesn't compile fails the bake. Not chosen: a committed key pair for
    the sandbox (its private key public, the sources and outputs drifting
    apart).
    - **Through the running app, with blökkli's CLI** (the user, 2026-11-29,
      phase 6a): `blokkli composition compile` posts each source to the compile
      route with a token it mints, so the bake needs the frontend's daemon (the
      hosted deploy starts its new build on a port of its own for the bakes).
      Replaces "no Nuxt daemon needed": a project's `icons.ts` may import
      virtual Nitro modules (the sandbox's reads the sprite's names), which only
      the app has, and no project should copy its icon names.
  - **The signature's format:** Node signs EC keys in DER by default, WebCrypto
    verifies the raw form (r‖s, IEEE P1363): the route signs with
    `dsaEncoding: 'ieee-p1363'` (review finding 9).
  - **HTTPS or localhost only** (the user, 2026-11-23, review finding 9):
    `crypto.subtle` only exists in secure contexts. On an http origin (a staging
    host, a phone on `http://192.168.…`) the browser can't verify, so the SPA
    and the editor render no compositions, with a warning in the console and a
    message in the editor that says why. Server rendering verifies in Node,
    everywhere. Not chosen: a JavaScript fallback (`@noble/curves`) loaded when
    `crypto.subtle` is missing; verifying in Nuxt's server when it proxies the
    GraphQL responses (not every adapter's data passes through it).
  - **The renderer checks the tree again** (the user, 2026-11-22, review finding
    2), with the compiler's lists (`runtime/helpers/markup.ts`) and the current
    definitions:
    - elements in `ALLOWED_ELEMENTS`;
    - attributes that are global, the element's own, or ours (`data-bkc-*`,
      `class`, `id`);
    - `href` a fragment (`#` and the id pattern; see "`<a href>` is only for
      anchors");
    - primitives known, their props checked against their definitions (a prop
      that became `url` goes through `sanitizeUrl`);
    - placed paragraphs of a promoted type;
    - added with the later decisions (the user, 2026-11-23, second review,
      finding 6; a requirement for the renderer):
      - **`style`:** stored as property and value pairs, never as a string. The
        property is a custom property (`--[a-z][a-z0-9-]*`) or a known one; the
        value has no `;` (Vue's server renderer joins `key:value;`, so it would
        add a declaration the client then refuses) and no `url(`, `image-set(`
        or `element(`, prefixed or not (the string checks of "Nothing stored
        goes blank");
      - **`{{ }}` and text props:** strings, escaped by Vue as text;
      - **the mechanics' props:** checked against the mechanic's definition, as
        the primitives' are, URLs through `sanitizeUrl`;
      - **ids:** `ID_PATTERN` and the reserved ids (see "Reserved ids are
        refused when compiling");
      - **the images' values,** before anything is computed from them: a ratio
        is two numbers (`4/3`), a share a percentage or a length, breakpoint
        names those of the current definitions.

    Anything else is dropped. So a hole in the compiler, which signs any source,
    or a leaked key can't put a script or an event handler on a page. The lists
    are 4 KB and the renderer imports that file already. The CSS has the
    signature, and the checks for holes found later ("Nothing stored goes
    blank"): checking it fully again would need postcss in the browser. Not
    chosen: the signature only; a denylist in the renderer as the main check.

  - **Asymmetric keys,** because the single-page app and the editor render in
    the browser, where a shared secret (HMAC) can't go. The private key is an
    environment variable of Nuxt's server (`.ddev/.env.web` in the sandbox), the
    public key is in the public runtime config. The renderer accepts a list of
    public keys, so a key can be replaced, and a list of revoked ones (see
    "Nothing stored goes blank").
  - **The scope comes from a hash of the normalized source,** not from the
    paragraph's UUID: the option is copied along, and the UUID changes with
    every copy. Not of the output (before; second review, finding 12): the
    output holds names renamed with the scope (`pulse-c7f2a91e`).
  - **The scope is a value of our own attribute:** `data-bkc="c1x9z"` (the user,
    2026-11-23, review finding 5), still a 32-bit FNV-1a. The POC's `data-v-c…`
    is Vue's prefix: a site component whose Vue id equals the scope would get
    the composition's rules, outside its containment. As a value, the hash can't
    land on our other attribute names either (`data-bkc-child`). Accepted: FNV
    can be aimed, so an author can give a composition another one's scope and
    restyle it where both render. Not chosen: SHA-256 truncated to 64 bits
    (aiming would take about 2^64 tries); a random value per compile.
  - **Dependencies** (measured 2026-11-22: esbuild, minified, for Node):
    `@vue/compiler-dom` and `@babel/parser` are in the server bundle already,
    because Vue's server renderer requires its SSR compiler
    (`@vue/server-renderer/dist/server-renderer.cjs.prod.js`). `postcss` and
    `postcss-selector-parser` add 146 KB, the compiler itself (`compile.ts` and
    its helpers) 20 KB, signing nothing (`node:crypto`). The two become
    dependencies of the package (dev and peer dependencies today).
  - **Values:** the tool can check each declaration with
    `CSS.supports(property, value)` in the editor, against the browser's own
    grammar.
  - Costs:
    - the renderer waits for the verification, which is asynchronous (e.g. in
      `useAsyncData`, without a request);
    - every write goes through Nuxt's server or the signing script: seeded
      content and imports carry outputs signed with the site's key;
    - a compiler change that changes the output: a converter in the renderer;
    - outputs of a compiler with a hole stay signed: a check in the renderer
      that drops what it let through ("Nothing stored goes blank").
  - Not chosen:
    - **`@scope` around the CSS when rendering,** with a string check: 89.91% of
      the browsers in Switzerland have it (caniuse, 2026-11-22), and the others
      drop the whole block. CSS nesting (WordPress 7.0's way) has the same
      problem.
    - **A scanner of a strict subset when rendering,** putting the scope in
      front of every selector: a parser of our own that the page's safety
      depends on.
    - **The styles as JSON,** as visual builders store them: a second CSS to
      define, document and translate both ways. (What the agent writes; the
      output stores its CSS as rules, see "Nothing stored goes blank".)
    - **Drupal with css-sanitizer** (TemplateStyles' library, PHP): every
      backend would need a sanitiser of its own, the mock playground too.
    - **Shadow DOM:** the page's CSS doesn't reach inside, the page's rules beat
      `::slotted()`, and server rendering, hydration and the editor would need
      workarounds.
    - **css-tree** (the spec's tokenizer, checks values against the grammar):
      about one release a year (3.1.0 in December 2024, 3.2 in March 2026),
      while postcss and postcss-selector-parser had four releases each since
      October. **lightningcss:** a native binary of 9.6 MB per platform.

- **No loops, and values without evaluation** (the user, 2026-11-24, second
  review, finding 11: loops removed). Replaces "Template expressions and the
  script are evaluated when written" (2026-11-22: real JavaScript in
  `<script setup>`, run once when written, in QuickJS or an evaluator of ours),
  and `v-for` over a number or a constant array as `repeat` nodes (2026-11-23,
  review finding 4). Once the output is checked as data (review finding 3),
  QuickJS only bought the agent any JavaScript, at the price of isolation, time
  limits and a worker pool on the server.
  - **What the agent writes:** Vue's syntax, without anything to run, and
    without `v-for`: every element is written out (48 dots are 48 `<span>`s). A
    binding names a value: a constant, a member of it (`hero.image`), or an
    inline literal. No operators, no calls, no functions; the script stays
    constants only (see "Structured values").
  - **CSS does the math:** `calc()`, `sin()`/`cos()` (all three engines since
    2023), `round()`/`mod()` (since 2024); a browser without one drops that
    declaration, not the block. A value per element is a custom property in a
    `style` attribute the agent writes (`style="--i: 3"`), or a rule with
    `:nth-child()`. Values that look random are numbers the agent writes.
  - **Why no loops:** a `repeat` node needed data per copy (texts, attributes,
    props from an array), indices for nested loops, seeds for random values per
    copy, an index base and ids per copy (second review, finding 11). Written
    out, the elements only cost source size. Not chosen: number loops as
    `repeat` nodes, the renderer giving each copy `--i`, `--n` and `--r1` to
    `--r5` (review finding 10); array loops expanded by the compiler.
  - **Why that's enough:** the state at runtime belongs to the mechanics
    (`data-*` attributes and custom properties, which CSS reads; see "Headless
    mechanics" under "Interactivity"). Everything else is fixed when the agent
    writes.
  - **Example:**

    ```vue
    <script setup>
    const hero = { ratio: '16/9', priority: true }
    </script>

    <template>
      <div class="orbit">
        <span class="dot" style="--i: 0" />
        <span class="dot" style="--i: 1" />
        <span class="dot" style="--i: 2" />
      </div>
      <ParagraphImage key="hero" media="42" :image-style="hero" />
    </template>

    <style>
    .dot {
      rotate: calc(var(--i) * 120deg);
      animation: pulse 2s calc(var(--i) * 40ms) infinite;
    }
    </style>
    ```

    Stored (`compiled` is one string, here written out), and the source beside
    it:

    ```json
    {
      "version": 1,
      "scope": "c7f2a91e",
      "tree": [
        [
          "div",
          { "class": "orbit-c7f2a91e" },
          ["span", { "class": "dot-c7f2a91e", "style": "--i:0" }],
          ["span", { "class": "dot-c7f2a91e", "style": "--i:1" }],
          ["span", { "class": "dot-c7f2a91e", "style": "--i:2" }]
        ],
        [
          "#hero",
          "image",
          { "imageStyle": { "ratio": "16/9", "priority": true } }
        ]
      ],
      "css": [
        [
          ".dot-c7f2a91e",
          "rotate:calc(var(--i) * 120deg);animation:pulse 2s calc(var(--i) * 40ms) infinite"
        ]
      ]
    }
    ```

    `:image-style` and the constant are gone: the value is in the tree. The CSS
    is stored as rules (second review, finding 4), the declarations as
    `prop:value` (second review, finding 6), in the short form every page view
    loads (see "Storage"). The renderer writes the scope attribute before each
    selector (`[data-bkc="c7f2a91e"] .dot-c7f2a91e`); it's on the composition's
    wrapper (see "Scoped by a prefix" below). `pulse` keeps its name because the
    example doesn't define it; a `@keyframes pulse` in the block would become
    `pulse-c7f2a91e`. The containment, the `--space-*` tokens and the
    reduced-motion rule are the module's rules, not the composition's (see "The
    project's definitions stay out of the signed output").

  - **Static styles are `style` attributes,** `:style` and a plain `style`
    alike, with Vue's precedence: they beat every class rule, only `!important`
    gets past them. Before: static styles became rules selected by a
    `data-bkc-s` attribute, which lost to more specific class rules, against
    what the agent knows from Vue. Not chosen: `!important` on those rules; an
    id's weight through `:is([data-bkc-s="3"], #_)`; order only.
  - **Requirement: a project's CSP allows style attributes** (the user,
    2026-11-23, review finding 12): `style-src-attr 'unsafe-inline'`. Not
    `'unsafe-inline'` in `style-src`: a browser ignores it next to a nonce, as
    in nuxt-security's strict mode. `<style>` elements keep the nonce. In all
    three engines since December 2022; an older browser falls back to
    `style-src` and drops the attributes. The directive applies to every page of
    the site, not only to compositions: any other HTML injection on the site
    gains style attributes too (a full-viewport overlay), and `img-src 'self'`
    still lets same-origin GET requests through. An attribute only styles its
    own element, with no selectors to read the page. About 22% of sites send a
    CSP at all (Web Almanac 2025), and few of those block style attributes. The
    sandbox's `nuxt.config.ts` needs it.
    - **The editor probes for it** (the user, 2026-11-24, second review, finding
      10): it never sees a violation, because editors get the SPA and Vue's
      client sets styles through the CSSOM (`style.cssText`, `setProperty`),
      which the CSP doesn't cover; only style attributes from the HTML parser or
      `setAttribute('style')` are blocked, so only server-rendered pages break
      (and hydration doesn't set them again). At start, the editor sets
      `setAttribute('style', '--bk-probe: 1')` on a hidden element and reads the
      computed style; if the value is missing, it says that server-rendered
      compositions lose their style attributes and names the directive. Not
      chosen: a build-time warning from nuxt-security's config, alone or with
      the probe; nothing that checks.
  - **Refused:**
    - `v-for`: every element is written out, values per element as custom
      properties or `:nth-child()`;
    - `v-if` and `v-show`: the state at runtime is the mechanics';
    - expressions (`i * 7.5 + 'deg'`, `colors[i % 3]`,
      `:class="{ big: i > 3 }"`): CSS computes, `:nth-child()` selects;
    - event handlers (`@click`): the mechanics' triggers replace them;
    - dynamic attribute names (`v-bind="obj"`, `:[name]`; the user, 2026-11-22,
      review finding 3): every attribute name is written out, only values are
      bound.
  - **Checked as it's stored, not as it's written** (the user, 2026-11-22,
    review finding 3): the compiler puts the constants in, then checks the
    result:
    - attributes, names and values, with the same lists;
    - each `:style` entry parsed on its own, exactly one declaration, or an
      error at the binding (`red; position: fixed` would add another), then
      checked like the `<style>` block's declarations;
    - the constants are plain data (strings, numbers, booleans, arrays, plain
      objects), copied into objects without a prototype; `__proto__`,
      `constructor` and `prototype` as keys are refused.

    Not chosen: escaping the values (CSS has no general escaping for values).

  - **Can't do:** values that CSS can't compute.
  - **Text split into words or letters** (text reveals, typewriters): possible
    with plain text, each word or letter a `<span>` the agent writes out (before
    "Not covered": the texts were child paragraphs).
  - **Not chosen:**
    - **QuickJS on the server:** all of JavaScript, but it needs isolation, time
      and memory limits and a worker pool (review finding 4).
    - **An evaluator of ours for a subset** (literals, arithmetic, `Math.*`,
      `.map` with arrow functions): escapes through member access
      (`''.constructor.constructor('…')()` reaches `Function`) would be our
      bugs, next to the signing key.
    - **Storing compiled, signed JavaScript** (Vue's render function). The
      signature only says that our compiler made it, and Vue's compiler copies
      the template's expressions into it verbatim. Template expressions only see
      the component and a list of globals (`Math`, `Date`, `JSON`, …), but Vue's
      docs call an untrusted template equivalent to running arbitrary JavaScript
      (`{{ $el.ownerDocument.defaultView.fetch('/…') }}`). With a check in
      front, two problems stay: server rendering runs the render function in
      Node, next to the signing key, so a hole in the check runs code on our
      server; and without `eval` in the CSP the code would reach the browser as
      a module per composition, or inline in the server-rendered HTML.
  - Open:
    - **Plain text in the markup, not translatable for now** (the user,
      2026-11-23; replaced for the texts by `texts.md` on 2026-12-10, not built
      yet: the source refers to texts by key, `{{ texts.title }}`, and the words
      live in a translatable field; literal text stays allowed, untranslatable):
      a composition may hold plain text in its source, as DOM text, in
      attributes (`title`, `aria-label`) and in the props of primitives and
      mechanics. It's part of the signed output and the same in every language.
      Translatable texts are a separate feature of blökkli: texts by key on a
      block that has no field for them, plain text in the DOM and in attributes,
      edited inline or in a panel, translated with blökkli's tools; in Drupal a
      key-value field type of `paragraphs_blokkli` that `blokkli_fragment`
      (whose texts are hard-coded today) and the composition type would both
      use. Not part of this plan. Why: "Texts are child paragraphs" assumes
      every text is DOM text, but attributes and props hold text too, and
      couldn't be translated either. Until then:
      - in translating mode the plain texts can't be changed: they'd change in
        every language;
      - they're edited through the agent only, not on the canvas;
      - Drupal doesn't index them (the source is inside the signed string), and
        links in the markup don't count as uses (second review, finding 7). Not
        chosen: Drupal decoding the tree; an unsigned extract of texts and links
        next to the output for the backend.

      `<Title>` and `<Text>` go (the user, 2026-11-23): all text is plain text
      in the markup until the separate feature exists, and the title and text
      types are no longer promoted for compositions. Inline markup is the
      markup's own (`<p>`, `<strong>`, `<a>`). Texts from constants are allowed:
      `{{ name }}` and bindings on text props name a value (a constant or a
      member of it), with no expressions, as every binding. Not chosen: keeping
      both tags next to plain text (translatable and editable on the canvas, but
      the agent writes plain text by reflex); keeping `<Text>` only, for rich
      text.

    - **No layout primitives** (the user, 2026-11-23): `Box`, `Stack`, `Grid`,
      `Spacer` and `Divider` go; layout is plain HTML and CSS with the tokens as
      custom properties. The agent used them twice in the test page's 173
      elements. `Icon` and the mechanics stay. `Button` goes too (the user,
      2026-11-24: buttons are placed link paragraphs, see "Links"), and with it
      the class templates and the safelist (`classes.generated.txt`). Not
      chosen: keeping them as an option; having the guide push the agent towards
      them.
    - **`<template>` around the markup is accepted** (the user, 2026-11-23):
      agents write SFCs that way by reflex; the compiler unwraps a single
      `<template>` at the top. (Texts marked by their element and a `key` for
      every text, proposed on 2026-11-22, are gone with "Plain text in the
      markup".)

- **Scoped by a prefix: every selector a descendant of the composition** (the
  user, 2026-11-22, review finding 1). `.card` becomes `[data-bkc="…"] .card`.
  Only the composition's wrapper carries the attribute (an attribute, not an id:
  an id would put every rule far above the site's class rules).
  - **The wrapper can't be styled:** it's never the element a rule styles, so
    its containment, its `container-type` and the tokens' properties stay as
    they are. In the POC the root carried the scope, and
    `.bk-composition { contain: none; position: fixed; inset: 0 }` won over the
    containment (same specificity, later). The agent writes its own outer
    element when it needs one.
  - **Every selector starts inside the wrapper** (the user, 2026-11-23, second
    review, finding 1; a requirement for the compiler's rewrite). A rule with an
    empty selector (`{ position: fixed }`, or only a comment before the brace)
    becomes `[data-bkc="…"] `, which is the wrapper itself; one that starts with
    a combinator (`~ .x`, `+ .x`) reaches the wrapper's siblings. Both pass the
    POC's last check, which only looks for the scope in the selector.
    - The compiler refuses an empty selector and one that starts with a
      combinator (`>` too), with the line.
    - **The renderer writes the prefix** (the user, 2026-12-04, with the short
      stored form; see "Storage"): the output stores `.card`, and the renderer
      writes `[data-bkc="…"] ` before each part of a selector list. So every
      part is scoped by construction, and the last check, in the compiler and
      again in the renderer (`isSelectorPart`), is that a part isn't empty,
      doesn't start with a combinator, and holds nothing that ends or escapes
      the rule (`\ { } ;`, a comment, an unclosed quote or bracket). Before, the
      prefix was stored and checked: each selector was the scope attribute, a
      descendant combinator, then a compound that isn't empty.
  - **Ancestors outside don't count:** `html:has(…) .offer` becomes
    `[data-bkc="…"] html:has(…) .offer`, which matches nothing. Selectors inside
    `:is()`, `:where()`, `:not()` and `:nth-child(… of …)` still look outside
    (review finding 7).
  - **The editor's markers are accepted** (the user, 2026-11-23, review finding
    7): while editing, every placed paragraph carries `data-bk-uuid` and
    `.bk-field-list-item`, so `.offer:has([data-bk-uuid])` only matches in the
    editor. An agent writes that only on purpose, and whoever writes
    compositions is trusted by their permission. It can deceive a reviewer, not
    leave the containment. Not chosen: refusing our own names (`bk-`,
    `data-bk-*`, `data-blokkli*`, substring matches on `class` and `id`).
  - **It reaches into the placed paragraphs, on purpose:** a project's link
    paragraph may come unstyled, and styling it is the agent's job.
  - Not chosen: Vue's scoped CSS (the attribute on every element, appended to
    the last compound), which keeps the insides of the placed paragraphs out of
    reach; both together.
  - **What the agent knows of a paragraph's markup** (the user, 2026-11-23):
    - **The guide, generated at build time from each component for
      compositions:** its template's tags and classes, per promoted type. Where
      the template is no picture of the result (`v-if`, `v-html`, `:is="tag"`),
      the guide says so ("rich text: the text format's elements").
    - **Projects give their components classes worth selecting** (the user,
      2026-11-24, second review, finding 13), as they would for a person styling
      them (`.image-caption`, not `md:w-1/2`). The guide lists the tags and the
      classes that need no escape; utility classes such as `md:w-1/2` or
      `[&>p]:mt-2` stay out. The compiler keeps refusing escapes in selectors,
      and its message says to select by tag or by the component's own classes.
      Not chosen: escapes in class names, checked unescaped and written back in
      one canonical form.
    - **A tool of its own returns the rendered HTML** of the composition's
      children from the editor's DOM, without the editor's attributes, texts
      shortened: always current, and the agent needs to see what renders anyway.

    Not chosen: parts the component declares (`data-part="label"`, described in
    `defineBlokkli`), a stable contract but work for every project's developers.

  - **What blökkli renders inside a composition while editing** (checked
    2026-11-23; accepted by the user):
    - outside it: the overlays, the selection, the add buttons and inline
      editing are teleported into the editor's layout
      (`editable-field/index.vue`); the classes on `html` and `body` don't
      count, only descendants of the wrapper match;
    - inside it, attributes and a class: `data-bk-uuid` and
      `.bk-field-list-item` on every placed paragraph,
      `data-blokkli-editable-field` and `data-blokkli-droppable-field` from the
      directives (`blokkliDirectives.ts`), `data-bk-diff-active` while a diff is
      shown. They change nothing unless a rule selects them (review finding 7);
    - inside it, elements, in two cases: the diff view writes `<ins>` and
      `<del>` into a text (`useEditableFieldOverride.ts`), and a placed
      paragraph whose type has no component renders the editor's "not
      implemented" placeholder. The agent's rules may style both.
    - Inline editing writes the value into the element itself, the same markup
      visitors get.

    Not chosen: editor styles for the diff's `<ins>`/`<del>` that win against
    the agent's rules.

- **Nesting checked against HTML's content model** (the user, 2026-11-23, review
  finding 17). The DOM accepts any nesting, the HTML parser doesn't: on a
  server-rendered page it rewrites `<p><p>…</p></p>` into two siblings, and
  Vue's hydration finds another tree (it warns, rebuilds the nodes, the layout
  jumps). The SPA and the editor build the DOM directly and look right.
  - **The tools parse the result again before they write** (the user,
    2026-11-24, second review, finding 8; replaces a table of the content model
    in `markup.ts`, which only knew HTML elements: an image's root is a `<div>`,
    a link paragraph an `<a>`, `<Tabs>` `<button>`s). After compiling, the tool
    assembles the composition's HTML: the agent's elements from the tree, the
    children that exist with their current HTML from the canvas (by
    `data-bk-uuid`), new children, primitives and mechanics with the root of
    their component's template (extracted at build time for the guide; flow
    content where the root isn't fixed, `v-if` or `:is`). It parses that with
    the browser's parser, inertly (`DOMParser`), and compares. A difference
    refuses the write, with the compile errors and the line of the tree node
    ("`<div>` of the image `hero` inside `<p>`, line 12: the HTML parser moves
    it out"). Nothing is stored.
    - **Exactly what makes hydration jump,** looser than the content model:
      `<p>` in `<h2>` or an `<li>` outside a list are invalid, but the parser
      keeps them. Tried with jsdom (parse5, the spec's algorithm) on a DOM built
      as Vue's client builds it: an image's `<div>` in `<p>`, `<p><span><div>`,
      `<a>` in `<a>`, `<details>` in `<p>`, `<h3>` in `<h2>` and `<tr>` without
      `<tbody>` change; `<p>` in `<h2>` and `<span>` in `<p>` don't.
    - **Vue's own check** (`isValidHTMLNesting` in `@vue/compiler-dom` 3.5)
      doesn't do it: dev builds only, not exported, plain elements only, and
      only a direct parent (`<p><span><div>` passes). Its hydration warnings
      come too late, and the editor never hydrates.
    - **Not covered:** changes after the write, such as an image that renders a
      `<figure>` once it has a caption, or a component whose root a deploy
      changed. Not chosen: an analyzer with the same check whenever a
      composition renders in the editor; the check after the write; the table in
      the compiler.
  - `as`, `CHILD_ELEMENTS` and the rule for title and text children go: those
    types are no longer promoted (see "Plain text in the markup").
  - Not chosen: accepting the jump.

- **Friction for the agent** (the user, 2026-11-23, review finding 18):
  - **It looks like Vue but isn't:** the guide lists the differences first
    (`@click`, `ref()`, `v-if`, expressions; `{{ }}` only names a value), and
    every refusal says what to use instead (a mechanic, a custom property in
    `calc()`, `:nth-child()`, each element written out for `v-for`). The errors
    are where the agent learns.
  - **Running numbers:** `content` also takes `counter(name)` and
    `counter(name, <style>)`, for numbered steps or a large "01". Numbers need
    no translation; counter names are renamed with the scope (review finding 8).
    No strings, so no `counters()` with a separator.
  - **`var()` passes `CSS.supports` whatever else the value holds**
    (`color: var(--colr-text)`, `padding: var(--space-lg) 10pz`): accepted, such
    mistakes show on the page. Not chosen: checking the names against the tokens
    and the composition's own properties, then testing with the tokens' values
    put in.

## Where the POC stands

Second iteration (2026-11-14): the agent writes markup and `<style>` blocks, the
server compiles and checks them. The primitives' props still map to a fixed set
of Tailwind classes that the build generates (the safelist and the `@source`
line in the sandbox's `main.css`); the agent's own styling is CSS.

- **Storage:** `{ version: 2, source }` as a JSON option
  (`dataType: 'composition'`) in the paragraph's `behavior_settings`, a base
  field that isn't translatable (`paragraphs/src/Entity/Paragraph.php`). Texts
  are in the source, in one language (replaced by child paragraphs on
  2026-11-15).
- **The check runs on Nuxt's server for now:**
  `POST /api/blokkli/composition/compile` (`runtime/server/compile.ts`), a pure
  function of the source, so it can take any input. Not the middleware's
  `onServerResponse` hook: that would have to find compositions in every
  response's shape (page, edit state, mutation results). The renderer asks it
  with `useAsyncData`; server rendering puts the answer in the payload. To be
  replaced by "Compiled when written, signed" (under "Decisions").
  - Vue's template parser (`@vue/compiler-dom`) reads the markup; tags with a
    capital are primitives, the others must be in `ALLOWED_ELEMENTS`
    (`runtime/helpers/markup.ts`, shared with the agent's guide).
  - Parts without an id get one in the source (`heading-1`, `div-3`); inline
    elements get none.
  - CSS: postcss checks it, then the scoping (postcss-selector-parser, as Vue's
    scoped styles: the scope attribute on the last compound; to be replaced by
    "Scoped by a prefix" under "Decisions") and a last check that drops any rule
    without the scope. Not `@vue/compiler-sfc`: Nitro bundled its template
    engines (consolidate) and the whole frontend answered 500.
  - Every composition's CSS starts with containment, the tokens' custom
    properties (`--space-*`) and ends with the reduced-motion rule.
- **Rendering:** `CompositionRenderer` (the root, with the scope attribute, and
  the CSS through `useHead`), `CompositionNodes` (a render function over the
  server's tree). In the browser, the CSS goes in a `<style>` element without
  the nonce: fine on the dev server, to check against a build.
- **Agent:** `get_composition_guide` (the guide, generated from the definitions,
  the tokens and the markup rules), `get_composition`, `create_composition`,
  `edit_composition` (replaces a snippet, like `str_replace`),
  `update_composition`, and the skill. Every mutation compiles first and refuses
  the source with every error and its line. Not tried with the model yet.
- **Editor:** the options overlay edits the whole source ("Composition
  (source)"): its `getData()` returns `{ version: 2, source }`, without
  compiling or creating and deleting the children. To become a minimal,
  read-only viewer of the source, for debugging and for seeing what the agent
  wrote; edits go through the agent (the user, 2026-11-23, review finding 15).
  Not chosen: saving the way the agent's tools do (a token, the compile route,
  the one mutation); removing it. A sidebar that showed the parts' tree and
  edited a part's markup was removed (2026-11-15): it was the only panel that
  opened by itself, and the child paragraphs made it unneeded.
- **Sandbox:** tokens with `property`/`propertyValue` and the breakpoints'
  `minWidth` (`sandbox/frontend/blokkli/composition/tokens.ts`), `@theme static`
  in `main.css`, the XSS validator off for the compile route (`nuxt.config.ts`).
  The paragraph type `composition` is in `sandbox/drupal/config/sync` (imported
  on the dev site; `ddev reset` restores a bake from before it, so
  `ddev drush cim -y` after it).
- **The front page's edit state** (owned by the admin: `ddev drush uli /de`)
  holds two samples: a hero with an image and a gallery (the first composition),
  and a pair of images the agent's tools created (at the end).

Third iteration (2026-11-14): images as child paragraphs.

- **Drupal:** the composition type has `field_paragraphs` (only `image` for now,
  not translatable). `blokkli_playground`'s mutation `update_composition`
  (`src/Plugin/ParagraphsBlokkli/Mutation/UpdateComposition.php`) takes the
  whole state: the option's value and the children as JSON (the GraphQL
  extension only builds input types for the module's own mutations). It extends
  `AddMutationBase`: new children get its access checks, templates and
  validation.
- **The key:** the option `bkCompositionKey` on each child, the id of its tag.
  The edit state has a new paragraph's options in `state.mutatedOptions`, not in
  the field list's `options` (those come from the stored paragraph): merge both,
  as `BlokkliField` does.
- **The compiler:**
  - a tag of a promoted type (`<Image>`) becomes a `child` node; its other
    attributes are field values, which leave the source (`compiled.children`);
  - `<script setup>` constants and `:image-style` are parsed with
    `@babel/parser` and only literals pass;
  - the placement (`sizes`, the largest width per window range, the ratio) is
    computed from the tokens' `layout`, and each child's ratio becomes CSS on
    its box.
- **Promoted types:** the template `composition-children` lists the types with
  `renderFor: { parentBundle: <a composition type> }`. A complex option type can
  say `nestsBlocks`, so the composition counts as a block with nested blocks
  (`BlockBundleWithNested`, which `parentBundle` takes).
- **Rendering:** `CompositionRenderer` takes the field's list (the edit state's
  while editing and in the preview), provides what a field provides, and while
  editing registers the field with `hostPlacesBlocks` (core's new flag: no drop
  slots, no add buttons before or after). `CompositionNodes` renders a child in
  a box (`data-bkc-child`) as `BlokkliItem`, the editor's variant while editing,
  so it's a real block. `useCompositionChild()` (`#blokkli/composition/child`)
  gives the component its placement.
- **Sandbox:** `Paragraph/Image/Composition.vue` fills its box, `srcset` from
  three image styles (medium, large, content), `sizes` from the placement, eager
  and `fetchpriority="high"` with `priority`. The tokens' `layout` is
  `container-wide`: 75rem, less the gutters.
- **Agent:** create, edit and update go through `prepareCompositionUpdate` /
  `buildChildren` (`composition_helpers.ts`): one mutation (`addNewBlocks` with
  children, or `updateComposition`). The guide lists the promoted types with
  their reference and link fields, and the constants.
- **Tried in the editor** (scripts, no model): create with two images, add a
  third with `edit_composition`, change the layout (same UUIDs), remove a tag
  (its paragraph goes), change `media` in the source (same UUID, new image),
  click an image (the image paragraph is selected, breadcrumb Composition »
  Parts » Bild), the preview (rendered without the editor). No console errors.

Gaps:

- **Reading field values back:** `get_composition` shows the tags without
  `media`; nothing reads a reference's value generically. The agent knows the
  ids it wrote.
- **Texts of children** (an image's caption) aren't offered: the component for
  compositions doesn't show them, and texts are undecided ("Texts as child
  paragraphs").
- **The structure view** doesn't list the children.
- **Drupal and the promotion must agree:** the field's allowed types and the
  components for compositions are configured apart.
- **`@babel/parser`** isn't a dependency of the package yet (it comes with
  `@vue/compiler-core`).
- `typecheck:build` fails on `build/templates/primitives.ts` (from the second
  iteration): it imports runtime helpers that `tsconfig.node.json` doesn't list.

Then (2026-11-15):

- **The sidebar is gone** (see "Editor" above).
- **The children stay in place:** core's permissions provider has
  `isBlockPlacedByHost` (the registered field's `hostPlacesBlocks`) and
  `canChangeBlockContent` (read-only field, restricted ancestor). A placed block
  fails `canChangeBlockField`, which dragging, delete, duplicate, conversions,
  swap and the agent's move, delete, duplicate and rearrange tools check, and
  `canChangeField` is false for its field. `canEditBlock`,
  `getBlockPermissions`, the edit action and the agent's content tools
  (`requireCanChangeBlockContent`) only ask about the content. Delete, duplicate
  and "make reusable" say why ("This block stays where the block around it
  places it."), and the agent's tools tell it to change the composition instead.
- **Tried in the editor** (scripts): the images in the front page's compositions
  are placed, can't be dragged, deleted or duplicated, and stay editable (the
  edit action, `field_media`); the compositions themselves still drag. The
  agent's delete, duplicate and move tools refuse them.

Fourth iteration (2026-11-15): texts as child paragraphs.

- **Drupal:** the composition's `field_paragraphs` also allows `title` and
  `text` (`ParagraphComposition.fieldParagraphs` is `[Paragraph]` now).
  `update_composition` takes an optional `langcode`: a child's text goes into
  that translation through the module's `updateTextFieldValue` (its format
  kept), and only a change in the host's source language marks the other
  translations outdated. Optional, because a stored mutation without it replays
  with null: a required context without a value throws, and the whole edit state
  failed to load.
- **Promoted text types:** the `composition-children` template records the field
  a component for compositions edits (`v-blokkli-editable:<field>`) as
  `textField`. A type with one takes content between its tags.
- **The compiler:** a child's content (`{ html, text }`, its HTML checked
  against the allowed elements, no classes or ids) leaves the stored source;
  `contentAt` says where it goes back. A self-closing child tag is stored with a
  closing tag. `as` is checked against `CHILD_ELEMENTS`. Text outside a child's
  tags is refused, with the tags that take text.
- **Rendering:** no box: `CompositionNodes` passes the class, the scope and
  `data-bkc-child` through `BlokkliItem` to the component's root;
  `useCompositionChild()` gives `as`. A child without its paragraph renders
  nothing. `data-bkc-node` (the sidebar's) is gone.
- **The tools:** `readAgentSource` puts each child's stored text
  (`fieldValue.readRawValue`, the current language) back between its tags, for
  `get_composition` and `edit_composition`. `buildChildren` sets the text field
  from the content: plain text for a plain field (with its maximum length), HTML
  wrapped in `<p>` if it isn't block level for a rich one. In translating mode
  the stored source must stay the same and no attribute may be set;
  `edit_composition` and `update_composition` work there.
- **Sandbox:** `Title/Composition.vue` (the `as` element, `h2` by default) and
  `Text/Composition.vue` (`rich-text`, `div` by default); the image's root is
  its box. The `heading` and `text` primitives are gone. The Aare composition
  uses `<Title>` and `<Text>` now.
- **A fix on the way:** the build's `extractScriptContent` took the skill's
  example `<script setup>` for a script block, so the composition skill had no
  name and was left out of the agent's skills since the third iteration. Only a
  file that starts with a tag has script blocks now.
- **Tried in the editor** (scripts, no model): converting the Aare composition
  (four text children, the CSS reaching `.copy h2`), reading it back, changing
  the title (same UUID), inline editing of the title, clicking it (the title is
  selected), `create_composition` with a title and a text in one mutation, the
  French translation (the eyebrow's text in French, German unchanged, changes to
  the structure refused), the errors for loose text, markup in a title and
  content in an `<Image>`. No console errors.

Gaps:

- **The Button's label** is still a prop in the source, untranslated. Resolved
  on 2026-11-24: buttons are placed link paragraphs, whose label is their
  `field_title` (see "Links").
- **Attributes with text** (`title`, `aria-label`) stay in the source,
  untranslated.
- **A tag's id changed by the agent** makes its text new: the old paragraph and
  its translations go (the risk under "Texts are child paragraphs").
- **The guide is per project:** the skill's example names the sandbox's tags
  (`<Title>`, `<Text>`, `<Box>`).

A test page (2026-11-21): the editorial mockup "A – Editorial Jubiläum" of the
design canvas, rebuilt on the dev site as `/de/850-jahre` (node 79, German, the
header without an image). Nine compositions, one per section of the mockup: hero
with an image mosaic, key facts, intro with a quote, programme, parade,
"Mitmachen" cards, the helpers' banner, chronicle, practical info. 95 children,
six images. Created with `create_composition` (scripts, no model), every source
accepted on the first try, then published.

Found on the way:

- **Nine requests to the compile route** when the page renders, one per
  composition: see "Compiled when written, signed".
- **What the CSS uses** (2026-11-22): 355 declarations, more than half of the
  sources. 109 of 115 selectors are a single class, the rest `.x:hover`,
  `.x:last-child` and `.x:hover .y`; 12 `@container`, 4 `@keyframes`. Gaps,
  colours and font families are tokens (34 of 36 gaps); ten font sizes are
  `calc()` of a token, line heights and weights mostly raw numbers.
- **Ids aren't rendered,** so `<Button url="#programm">` jumps nowhere.
- **Ids are plain HTML; placed paragraphs have a `key`** (the user, 2026-11-24,
  after the second model test). Replaces the decision of 2026-11-23 (review
  finding 19) that a part's id is rendered when a link in the composition points
  at it: the hero's "Zum Programm" is in another composition than the
  programme's `id="programm"`, so it would have jumped nowhere.
  - An `id` on an HTML element is rendered as written, so jumps work from
    anywhere: another composition, the page's navigation, a shared
    `/page#programm`. The guide says to write one only where something should
    jump to it.
  - Why that's enough: `id` did two jobs, the key the tool recognised a part by
    (the POC gave every part one, `div-3`, when the texts were stored per part)
    and the anchor. Since the texts are plain text in the signed source, nothing
    needs a key on an HTML element, and the parts get none.
  - The placed paragraphs keep theirs as `key` (`<ParagraphImage key="hero">`,
    the child's `bkCompositionKey`), never rendered; agents know `key` from Vue
    as an item's identity. An `id` on a paragraph's tag goes on its root, like
    its class.
  - A duplicate id on the page: the first wins (usually the site's, which comes
    earlier). With few ids, each on purpose, clashes with the site's (its CSS
    for `#header`, a skip link's `#main`) are as rare as with a human author.
  - Not chosen: rendered only when a link in the composition points at it;
    rendered when a link in any composition on the page does (the compositions
    would depend on each other, and links from outside them wouldn't count);
    always the root's, and the linked ones; never rendered; with the
    composition's scope (`programm-c1x9z`: no collisions, but no links from
    outside, and it changes with every compile).
  - **Reserved ids are refused when compiling** (the user, 2026-11-23, second
    review, finding 2): ids starting with `bk-` or `blokkli` (the editor's
    teleport targets, `#bk-canvas-overlay`, `#bk-toolbar-*`, come after the page
    content, so a composition's id would capture them), `useId()`'s shape (`v-`
    and a digit, which `<Popover>` links by), and the Nuxt app's `rootId` and
    `teleportId` from its config (the sandbox's root is `nuxt-root`; `__nuxt`
    already fails the POC's `ID_PATTERN`). Not chosen: the editor teleporting to
    elements instead of selectors; a fixed prefix on every rendered id; no ids
    while editing.
  - **DOM clobbering is accepted:** an id becomes a property of `window` when no
    real one has its name (`<div id="dataLayer">` before Google Tag Manager's
    snippet breaks it), but only where the agent wrote an id, which the guide
    keeps for jump targets, and writing compositions takes its own permission.
    Not chosen: only lowercase kebab-case ids.
- **The site's spacing doesn't see the heading** a composition starts with:
  every composition gets `mt-flow` (`useBlockSpacing`), half the mockup's space
  between sections.
- **The page's title is in the host's header**, so the hero composition starts
  below it, with the eyebrow and the lead; the mockup's hero holds the `h1`.
- **The page's header can be left out; the first composition then has the `h1`**
  (the user, 2026-11-24, after the fifth model test: the hero repeated the
  page's title as an `h2`, below the header's `h1`, and the agent didn't
  notice). The editorial page's option "Header" gets a third value, "None": no
  header band (breadcrumb, title, lead, image). The guide: headings start at
  `h2`, unless the header is off and the composition is the page's first
  section; then it writes the title as its `h1`.
  - The agent sees the option: `get_page_structure` lists the host's options.
    When a brief puts the title into a composition while the header is on, the
    agent doesn't repeat it: it asks the editor to switch the header off.
  - Costs: the `h1` is text in the markup, so renaming the page doesn't change
    it (the browser's tab, search results and menus get the new title); the
    title is edited in the page's form, no longer on the page; a page with the
    header off and no `h1` in its first section has none. The tool could warn
    about both (an `h1` while the header is on, none while it's off).
  - Not chosen: the agent leaving the title out (the mockup's hero loses it);
    accepting the title twice; a tag that renders the page's title in the markup
    (it would follow a rename, but it's one more tag, and the title isn't the
    composition's field).
- **No display sizes and no warning colour** in the tokens: larger numbers are
  `calc()` of `--text-h1`, the road closure's rule is ink.

## Open

### For the agent

- **Which HTML elements and attributes are allowed:** `ALLOWED_ELEMENTS` and
  `GLOBAL_ATTRIBUTES` in `runtime/helpers/markup.ts`, which the compiler, the
  renderer and the guide share (`section`, `div`, `h1`–`h6`, `p`, lists, `a`,
  `strong`, `figure`, `blockquote`, `time`, `details`/`summary`, tables, …). No
  `button`: buttons are placed link paragraphs and the mechanics' triggers.
- **The style guide:** generated from `tokens.ts` (with a description per token)
  or from the theme's CSS (the `@theme` block in the sandbox's `main.css`, whose
  comments already say what each colour is for). Tailwind only emits the theme
  variables that some class uses; `@theme static` emits all of them (tried
  2026-11-14). Tailwind 4 has one spacing variable (`--spacing`), the steps are
  `calc(var(--spacing) * n)`; named steps (`--space-md`) would come from the
  tokens.
- **Raw values warn, they aren't refused** (the user, 2026-11-24). The compiler
  knows the tokens and their values (the guide's), so it can say when a raw
  value equals one or comes close: the tool returns the warnings with a write
  that succeeded ("`#a3212b`, line 12: `--color-primary` has this value",
  "`37px`: the nearest step is `--space-lg`, 36px"), and the agent fixes them in
  the next call or leaves them. The test page (2026-11-22) had tokens for 34 of
  36 gaps and every colour and font family without being told. Not chosen: no
  message; raw colours refused (only tokens, `transparent`, `currentColor`,
  `color-mix()` and relative colours of tokens); raw colours, spacing and font
  families refused.
- **CSS:** see "CSS" below.
- **Seeing the result: left out for now** (the user, 2026-11-24). None of the
  agent's tools can return an image (`GenericToolResultBlock.content` is a
  string, `agent/runtime/shared/types.ts`), and no browser API takes a
  screenshot of the DOM (`getDisplayMedia()` asks every time). Until then the
  rendered HTML is the agent's view. Images in tool results would come as a
  feature of the agent module, with a capture. Candidates for the capture: HTML
  in Canvas (the recent proposal that draws elements into a `<canvas>`); a copy
  of the composition drawn through SVG `foreignObject` (modern-screenshot,
  html-to-image; breakpoints are container queries, so a copy at 375, 768 or
  1280 px wide shows each without changing the viewport). Not chosen: a headless
  browser on the server.
  - **A tool that measures the rendered composition** (boxes, computed colours,
    contrast; the user's idea, 2026-12-12): left out, a feature of its own. The
    widths discussed: the canvas only; a copy of the wrapper at a composition
    width, in the editor; the page in a hidden iframe at a viewport width (the
    responsive preview's URL). See `site-classes.md`.
- **Examples:** finished sections the agent adapts instead of starting from
  nothing.
- **Interactivity:** state, events and simple logic, without running code that
  the agent or an editor wrote. See "Interactivity" below.

### CSS

The agent's CSS is safe once it can't leave the composition. Raw CSS can:

- **reach the whole page and the editor:** `body`, `.bk-…`, hiding or faking
  things;
- **send requests:** `url()` loads any URL on the site with the visitor's
  cookies (the CSP only blocks other hosts), e.g. `url(/user/logout)`; attribute
  selectors with `url()` are the classic way CSS leaks data;
- **cover the page:** `position: fixed` with a high `z-index`, over the site and
  the editor's toolbar;
- **leak globally:** `@import`, `@font-face`, `@property`, `@layer`,
  `@counter-style`, keyframe names;
- **bypass translations:** text in `content: "…"`;
- **ignore motion settings:** `prefers-reduced-motion`, flashing.

What confines it:

- **Every selector scoped to the composition:** a descendant of its wrapper
  (`body {…}` becomes `[data-bkc="c1"] body`, which matches nothing; see "Scoped
  by a prefix" under "Decisions"). The POC does it as Vue's scoped CSS does
  (`@vue/compiler-sfc`'s `compileStyle()`, tried 2026-11-14), with the scope on
  every element: `body[data-v-c1]`. `@keyframes rise` becomes `rise-c1`, and
  `animation: rise …` follows. postcss-selector-parser, in the compiler. Not
  `@scope` (tried 2026-11-21): 89.91% of the browsers in Switzerland have it, a
  browser without it drops the whole block, and `@keyframes` and `@font-face`
  inside it stay global.
- **A CSS parser rejects the rest:** `url()` and `image-set()`, `@import` and
  the global at-rules, strings in `content` (only `""`). Allowed: `@media`,
  `@container`, `@supports`, `@keyframes` (renamed), `@starting-style`. postcss,
  in the compiler. For the compiler's rewrite (the user, 2026-11-23, review
  finding 8; the POC's `compile.ts` will likely be rewritten):
  - **Vendor prefixes are stripped before a function is matched:**
    `-moz-element(#__nuxt)` paints a live copy of any element in Firefox, and
    the POC let it through. Not chosen: refusing every prefixed function; an
    allowlist of functions (a new one such as `random()` would be refused until
    added).
  - **Strings outside `content` are accepted:** `list-style-type: "…"`,
    `text-overflow: "…"`, `quotes` and the like put text on the page that can't
    be translated, but only on purpose; a translation problem, not a security
    one. Not chosen: strings only in the properties that need them.
  - **Names that are global on the page are renamed with the scope,** as
    keyframes are: `--menu` becomes `--menu-c1x9z` in `anchor-name`,
    `position-anchor`, `anchor()`, `counter-*` and `counter()`. Otherwise the
    site's anchored popups attach to the composition and the site's counters
    count on. Not chosen: refusing those properties.
    - **Completed** (the user, 2026-11-24, second review, finding 12; a
      requirement for the compiler's rewrite): the timeline names too
      (`scroll-timeline-name`, `view-timeline-name`, `timeline-scope`, a dashed
      name in `animation-timeline`); in `style` attributes as in the `<style>`
      block; `list-item` is never renamed (the built-in counter of `<ol>`).
    - **Copies of a composition share the scope** (the same composition twice on
      a page: a library item, a copied paragraph), so their renamed names meet:
      - `view-transition-name` and `view-transition-class` are refused: two
        elements with one name make the browser skip the page's transition, and
        a composition has no script to start one of its own. Not chosen:
        accepting it; renaming it (before, 2026-11-23).
      - the wrapper gets `anchor-scope: all`, so anchor names only resolve
        within each copy, in browsers that have it; elsewhere the renaming still
        keeps the site's popups apart. Not chosen: accepting that copies attach
        to each other's anchors.
- **`contain: layout` on the composition's wrapper** (with `anchor-scope: all`,
  see above), which no rule of the agent's can match: fixed descendants are
  positioned inside it, and it has its own stacking context. The top layer
  (`popover`, a modal `<dialog>`) escapes it: only through the mechanics
  `<Dialog>` and `<Popover>` (see "Overlays on purpose" under "Interactivity").
  - **No paint containment** (the user, 2026-12-06): it clipped what sticks out
    of the composition, the carousel buttons' focus outline and shadow at its
    edges, a popover while editing, and art direction such as a negative margin.
    The agent is trusted with the whole composition already, and a person
    reviews it; what it can't do is cover the whole page (a fixed element stays
    inside). Not chosen: clipping with a margin (`overflow: clip` and
    `overflow-clip-margin`, which Safari doesn't have), keeping the clipping and
    moving our controls' rings inside.
- **Reduced motion:** a rule we append turns animations and transitions off
  under `prefers-reduced-motion: reduce`. An agent rule with `!important` and a
  higher specificity beats it: not an issue (the user, 2026-11-23, review
  finding 8).
  - **The rule removes animations, and the guide warns** (the user, 2026-11-24,
    second review, finding 9): with `animation: none`,
    `.x { opacity: 0; animation: fade-in 1s forwards }` stays invisible for
    exactly the visitors who asked for less motion. The guide says never to hide
    content in the base style: the start state goes in the keyframes
    (`from { opacity: 0 }`, with `backwards`). Not enforced. Not chosen:
    finishing animations instead (`animation-duration: 0.01ms`,
    `animation-iteration-count: 1`, `animation-delay: 0s`,
    `transition-duration: 0.01ms`, `animation-timeline: auto`).

**Checked when written, verified when rendered** (see "Compiled when written,
signed" under "Decisions"). What's stored is never trusted: anyone can write to
Drupal through the GraphQL mutations, past the editor and the agent's tools. The
renderer only renders an output that our compiler signed, so a tampered option
renders nothing. Mutation responses carry the state, so the editor gets the
signed output too.

- **What our code interprets** (the tree, props) needs no sanitiser: the
  renderer only does what it implements, so a tampered document can't add
  capabilities. The renderer checks the tree again with the compiler's lists
  (see "Compiled when written, signed"): unknown tags and attributes render
  nothing, unknown props are dropped, a prop's URL goes through `sanitizeUrl`
  (no `javascript:`), and an `href` in the markup is only a fragment. The POC's
  renderer doesn't yet.
- **What the browser interprets** (CSS, later rich text) is sanitised by the
  compiler, before it's signed. No parser ships to the browser.
- **The markup** becomes the tree in the compiler too.
- **The CSP is no safety net on server-rendered pages:** nuxt-security adds the
  response's nonce to every `<script>`, `<style>` and `<link>` in the HTML, the
  body included
  (`node_modules/nuxt-security/dist/runtime/nitro/plugins/40-cspSsrNonce.js`).
  Whatever is in the rendered HTML runs. The same goes for any `v-html` that
  renders on the server, compositions or not. A strict CSP does stop requests to
  other hosts (the sandbox's allows images from itself, `blob:` and YouTube's
  thumbnails, fonts only from itself), but a project may have a looser one.
  `</style` inside the CSS is escaped by unhead when it renders on the server
  (`tagToString`).
- **In the editor,** the client never turns the agent's source into CSS itself.
  Until the compile route answers, the composition keeps its last signed output.

How others do it (looked up 2026-11-22). None of them checks on every view:
those that take CSS from users they don't trust check it once, on the server
that stores it; the others only let trusted users write it.

- **WordPress 7.0, CSS per block:** text in the block's `style` attribute,
  wrapped when rendered in `:root :where(.wp-custom-css-<hash>) { … }`, nested
  selectors with `&`. Only users with `edit_css` (an alias of `unfiltered_html`)
  see the field; saving without it removes the CSS. The scoping is a
  convenience, not a boundary
  ([dev note](https://make.wordpress.org/core/2026/03/15/custom-css-for-individual-block-instances-in-wordpress-7-0/)).
- **Shopify, CSS per section:** scoped to the section, only `@media`,
  `@container`, `@layer` and `@supports`, URLs only from Shopify's CDN, 500
  characters
  ([help](https://help.shopify.com/en/manual/online-store/themes/customizing-themes/edit-code/add-css)).
  Its AI-generated blocks become Liquid files in the theme: code.
- **MediaWiki TemplateStyles,** editors' stylesheets for templates, on
  Wikipedia: css-sanitizer (PHP) tokenizes and parses the CSS, matches it
  against the grammar, drops what it doesn't recognise, writes it out again,
  puts `.mw-parser-output` in front of every selector and reports errors with
  line and position. It runs when the page is parsed and is cached with it
  ([help](https://www.mediawiki.org/wiki/Help:TemplateStyles),
  [library](https://www.mediawiki.org/wiki/Css-sanitizer)).
- **Old Reddit, CSS per subreddit:** a validator that writes a safe subset out
  again; images only uploaded ones.
- **Visual builders** (Builder.io's `responsiveStyles`, GrapesJS's
  `{ selectors, style }`, Gutenberg's style attributes) store styles as data,
  for their property panels.
- **In JS** there's no established CSS sanitiser, only small npm packages
  (`cssfilter`, `inject-stylesheet`).

Open:

- **Applied as a `<style>` with the page's nonce, on the server and in the
  browser** (the user, 2026-11-24). One path:
  `useHead({ style: [{ key: scope, textContent: css, nonce }] })`. nuxt-security
  puts the nonce on server-rendered `<style>`s, and unhead escapes `</style`. In
  the browser the nonce comes from the page:
  `document.querySelector('[nonce]')?.nonce` (the property: browsers hide the
  attribute's value after parsing). Under a strict CSP with `'strict-dynamic'`
  the app's entry script only loads with a nonce, so the SPA shell the editors
  get has one; without a CSP none is needed.
  - unhead dedupes by `key`: copies of a composition (one scope) insert their
    CSS once, and it stays until the last copy unmounts; on hydration unhead
    takes over the server's tag.
  - The same place in the cascade on both sides, so rules of equal specificity
    resolve the same way on a server-rendered page and after SPA navigation.
  - unhead 3.4.3 writes `textContent` (`$el.textContent = …`), which isn't a
    Trusted Types sink.
  - The module's own rules (the containment, `anchor-scope`, the reduced-motion
    rule, the tokens' custom properties from the definitions) are in the
    module's stylesheet, not in each composition's CSS.
  - Not chosen: a constructable stylesheet per scope in the browser
    (`adoptedStyleSheets`, which the review saw applied under the strict CSP):
    two paths, references counted by us, and adopted sheets come after every
    stylesheet of the document, so the cascade could differ from the server's.
- **Browser support:** scroll-driven animations (`animation-timeline: view()`)
  aren't in every browser yet; the skill tells the agent to write them so that
  the section is complete without them.
- **Interactivity without code:** decided, the mechanics and CSS (see
  "Interactivity"); `popover` only through `<Popover>`.

### Interactivity

Code that runs on the page is stored XSS: it runs for visitors, and in the
editor with an editor's session. The author is the agent, which reads content it
didn't write (search results, other pages, imports), and editors. The frontend's
CSP (`sandbox/frontend/nuxt.config.ts`) already turns no string into code:
`script-src` has only nonces and `'strict-dynamic'`, no `'unsafe-eval'` or
`'wasm-unsafe-eval'`; `script-src-attr 'none'`, `connect-src 'self'`,
`form-action 'self'`, Trusted Types in builds.

The options (B chosen on 2026-11-14, with the refinement; on 2026-11-22 A came
first, as headless mechanics: see "Headless mechanics" below; on 2026-11-23 A
only, B dropped: see "Interactivity: mechanics and CSS" under "Decisions"):

- **A, behaviours as primitives:** tabs, accordions, carousels as Vue components
  by developers; the agent uses them through props and slots.
- **B, an expression language in Vue's syntax:** state on a part,
  `@click="open = !open"`, `v-if`, `:class`. Parsed into a syntax tree when
  saved (acorn), only a few node types allowed, interpreted at render without
  `eval`. Only the composition's state, no `:href`/`:src`/`v-html`, events only
  on interactive elements. Refinement: expressions may call functions that
  blökkli and the project register (`scrollTo('form')`, `track('cta')`).
- **C, real JavaScript in a sandbox:** a worker or QuickJS in WASM that only
  changes state. Needs the CSP loosened, no server rendering.
- **D, stored code compiled like the project's:** stored XSS by design.

How others do it (2026-11-14):

|                             | Authors write                                                           | What keeps it safe                                       |
| --------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------- |
| Builder.io                  | Real JS: bindings, action handlers, page JS with `state` and `fetch`    | Roles: only developers may use code                      |
| Framer                      | React code components and overrides                                     | The site's own team writes them                          |
| Plasmic                     | State, interactions, JS expressions, functions from the codebase (`$$`) | Roles: content creators only use components              |
| WordPress Interactivity API | Directives that name state and actions, `!` is the only operator        | No expressions: the logic is the block developer's JS    |
| AMP                         | `amp-bind`: bounded expressions; `amp-script`: JS in a worker           | The grammar; the worker, whose changes apply after a tap |

- Builder.io evaluates on the server in isolated-vm, in the browser with
  `eval()` for anything beyond a property path: that needs `'unsafe-eval'`, or
  its Edge build, a JS interpreter that is heavier, slower and ES5 only
  ([CSP](https://www.builder.io/c/docs/csp-unsafe-eval),
  [custom code](https://www.builder.io/c/docs/custom-code),
  [roles](https://www.builder.io/c/docs/guides/roles-and-permissions)).
- Framer moved common overrides to built-in features: effects for animation,
  components for interactions, fetch for data
  ([overrides](https://www.framer.com/developers/overrides/introduction)).
- Plasmic's state is local to its component or page
  ([interactions](https://docs.plasmic.app/learn/interactions-reference/),
  [custom functions](https://docs.plasmic.app/learn/registering-custom-functions/),
  [content creator mode](https://docs.plasmic.app/learn/content-creator-mode/)).
- WordPress: a directive's value "is a string pointing to a specific state,
  action, or side effect"; `wp-html` only takes `asDangerousHTML()`
  ([directives and store](https://developer.wordpress.org/block-editor/reference-guides/interactivity-api/api-reference/)).
- AMP: no custom functions, classes or loops, only the document's state, at most
  250 operands per expression
  ([amp-bind](https://amp.dev/documentation/components/amp-bind),
  [amp-script](https://amp.dev/documentation/components/amp-script/)).

What it means here: the tools that allow real code trust their author, and make
code a permission for the site's developers. That doesn't carry over: the agent
would hold the permission, and with it any content it reads. The platforms with
many authors, WordPress and AMP, restrict the language instead, and Framer moves
the same way.

**Headless mechanics** (the user, 2026-11-22): option A, with the look left to
the agent. Clients compare with Canvas, Builder.io and Framer, so sliders, "show
X when Y is pressed" and animations, light and wild, should be possible.

- **What a mechanic is:** a component of ours that brings behaviour, state,
  keyboard handling and ARIA, but no look. It takes props with literal values,
  checked against its schema, and gives its state out as `data-*` attributes and
  custom properties, nothing else. The agent's markup and CSS do the rest:

  ```vue
  <Tabs default="fri" class="programme">
    <Tab value="fri" label="Freitag">…</Tab>
    <Tab value="sat" label="Samstag">…</Tab>
  </Tabs>

  <style>
  .programme [data-part='trigger'][data-state='active'] {
    color: var(--color-primary);
  }
  </style>
  ```

- **Interactivity stays CSS:** what a mechanic gives out only takes effect
  through the composition's CSS, which the compiler checks and scopes anyway.
  The only code that runs is ours.
- **Rendered by us:** the first state on the server (except `<CountTo>` and
  `<Countdown>`, see below), cleaned up when unmounted, every panel reachable
  while editing (or the triggers work there). Projects register their own
  mechanics with the same contract, like the primitives.
- **The CSP and custom properties:** a project's CSP allows style attributes
  (see "Static styles are `style` attributes" under "Decisions"), so a
  mechanic's first state renders on the server as attributes
  (`<Tabs default="sat">` shows Saturday before hydration; review finding 13).
  Live values are set through the CSSOM (`el.style.setProperty()`, what Vue's
  `:style` does in the browser), which no CSP stops.
- **Named widgets on shared engines** (the user, 2026-11-23): `<Tabs>`,
  `<Slides>`, `<Choice>`, `<Dialog>`, `<Popover>`, and those without a pattern
  (`<Steps>`, `<Pointer>`, `<Range>`, `<CountTo>`, `<Countdown>`). "One at a
  time" needs other roles and keys for tabs, a carousel or a radio group; each
  widget brings its own, written and tested once, so a composition can't get
  them almost right. The names are the ones agents know from Radix, Reka UI and
  shadcn; the parts are as few as possible (see "Our own, minimal" below). Still
  headless: they give out `data-state` and custom properties, the agent styles
  everything. The engines stay shared (one behind `Tabs`, `Slides`, `Choice`).
  Not chosen: generic mechanics with a pattern prop
  (`<OneAtATime pattern="tabs">`); generic mechanics with the roles left to the
  agent.
- **Our own, minimal** (the user, 2026-11-23): no headless library, and not Reka
  UI's compound structure (`TabsRoot`, `TabsList`, `TabsTrigger`, `TabsContent`)
  either: as few parts as a widget needs. Native elements where they exist:
  `<dialog>` and `popover` for `Dialog` and `Popover`. One shared engine behind
  `Tabs`, `Slides` and `Choice`. A few KB, no dependency, and our contract:
  `data-state`, custom properties, the first state on the server, every panel
  reachable while editing, props the renderer checks. We write and test the keys
  and roles. Not chosen: Reka UI for what it has (2.11.0, measured 2026-11-23
  with esbuild, minified, without Vue: Tabs 20.2 KB, 7.3 KB gzip; with Accordion
  33.9 KB, 11.3 KB; with Dialog and Popover 97.9 KB, 30.8 KB; its dependencies
  `@vueuse/core`, `@floating-ui/vue`, `@tanstack/vue-virtual`,
  `@internationalized/*`). Its Dialog and Popover portal their content to
  `<body>`, out of the composition's scoped CSS, and without the portal they
  stay clipped by the containment; it has no carousel and no scroll or pointer
  mechanics.
  - **Ours, measured** (2026-11-28, phases 5a to 5d; compiled with compiler-sfc,
    esbuild, minified, without Vue): `<Tabs>` with the engine 2.6 KB, 1.2 KB
    gzip; `<Choice>` 2.5 KB, 1.2 KB gzip; `<Slides>` with the texts 4.3 KB, 1.9
    KB gzip; `<CountTo>` 1.6 KB, 0.9 KB gzip; `<Dialog>` with the texts 2.6 KB,
    1.3 KB gzip; `<Popover>` 1.3 KB, 0.8 KB gzip; `<Steps>` 1.9 KB, 1.0 KB gzip,
    `<Step>` 0.7 KB, 0.4 KB gzip; `<Pointer>` 1.1 KB, 0.7 KB gzip; `<Range>` 1.6
    KB, 0.8 KB gzip.
- **`<Slides>`** (the user, 2026-11-27, phase 5b):
  - **No autoplay.** Slides that move on their own need a control to stop them
    (WCAG 2.2.2); pausing on hover and focus isn't one for touch and
    screen-reader users. Not chosen: a pause button; pause on hover and focus
    only.
  - **The controls' texts are built in** ("Previous slide", "Next slide", the
    role descriptions "carousel" and "slide"), in en, de, fr and it, by the
    page's language, English otherwise. A project changes them by replacing
    `Slides`. The agent writes only the slides' labels; `#prev`/`#next` take an
    icon, and then the text is the button's name. Not chosen: props the agent
    writes.
  - **The module's rules make the track scroll and snap,** at zero specificity
    like the hidden panels: a carousel works without the agent's CSS, and the
    agent's `width` on a slide makes a peek. Not chosen: the agent writing that
    CSS each time.
  - **While editing it's a pager:** one slide at a time, the buttons switch it.
    The editor follows no nested scrolling, so blocks in a scrolled track would
    get stale rectangles; the site's gallery does the same with proxy mode.
  - **Showing the slide or panel of a block selected elsewhere** (the structure
    panel) is left for later. Proxy mode doesn't fit: a composition's slides and
    panels are markup of one block, not the blocks of a field. `<Compare>`'s
    covered picture belongs here too (phase 5e): while editing it renders as on
    the page, and the editor picks by a block's box, which a clip doesn't
    change, so pointing can't reach the picture underneath.
- **`<Steps>`, `<Pointer>`, `<Range>`** (the user, 2026-11-28, phase 5d):
  - **Steps serves a range of patterns, not one:** an image per step, one
    graphic that changes, a progress bar, the active text highlighted, a sticky
    table of contents. So `<Steps>` wraps any markup, with `<Step>`s at any
    depth inside (a column, an `<li>`); `--index` and `--count` on the root
    reach everything inside it, and a visual compares its own `--i` with
    `--index`, or uses `:has()`. A definition's `inside` says so; the renderer
    counts the steps before rendering, so the server renders the first state.
    Not chosen: a `#visual` per `<Step>` (one pattern only); `<Steps>` holding
    only `<Step>`s and a `#visual` slot, like Tabs (no wrapper, no list).
  - **No `--progress`:** continuous effects are a `view()` timeline in CSS, as
    for reveals (no `<InView>`): no effect in Firefox until it has them, nor
    while editing. Steps only switches state, on an `IntersectionObserver`. Not
    chosen: `--progress` on the root or on each step, with a scroll listener.
  - **Still while editing, on its first step** (after the agent tests): the
    artboard moves the page with transforms, so a sticky visual stays at the top
    of the steps, and following the artboard switched it out of view. The
    preview shows it working. Not chosen: a click on a step showing it, as a
    tab's trigger does (a click on a placed paragraph inside a step would then
    switch the step instead of selecting it); following the artboard.
  - **Pointer's values stay where the pointer left:** the agent gates its
    effects with `:hover`. A tilt returns with its transition; reset to the
    centre, a spotlight fading out would jump, since custom properties don't
    animate. Nothing on touch screens, while editing, or under reduced motion
    (movement from an interaction, WCAG 2.3.3).
  - **Range takes a scale of its own** (`min`, `max`, `step`), so screen readers
    announce the real value (a year); `--value` stays 0 to 1. While editing it
    shows its start: the canvas takes the pointer. The guide centres a handle on
    the value and keeps a knob inside at the ends with `clamp()`: the agent left
    the handle's edge at the value, and the composition cut off its half at 0
    and 1.
  - **A trigger takes only components with a phrasing root** (`<Icon>`,
    `<CountTo>`): before, only those with a trigger slot were refused there, and
    a `<Range>` would have put an `<input>` in a `<button>`.
- **The site's controls** (the user, 2026-11-28, phase 5e): the agent styled
  every mechanic's controls from scratch, so they looked different on every
  page, and got a before/after handle almost right twice.
  - **Which:** the controls a visitor learns once: Slides' previous, next and
    plain dots, the Dialog's close button and its backdrop, Compare's handle.
    Tab triggers, Choice's options, the overlays' triggers and boxes belong to
    the section's design and stay the agent's (a lightbox wants no frame, a
    "read more" a padded box). This changes "Still headless" for those controls:
    the site gives their look, the agent places and orders them.
  - **Their look:** blökkli's neutral one, or the project's CSS per mechanic,
    written with its selectors in `:where()` (zero specificity, as the module's
    rules, so the agent's selectors outweigh it). Not chosen: an `@layer` (its
    order against the site's Tailwind layers depends on which stylesheet comes
    first); colour ids of blökkli's colour options.
  - **The opt-out:** `unstyled` per mechanic, for a control unlike the site's;
    then all its controls and its icon slots are the agent's. No warning when
    the agent restyles a control without it. Not chosen: per control; the icon
    slots as a quiet icon-only opt-out.
  - **The composition adapter:** a runtime adapter of the project's (the colours
    approach: values it may read at runtime), for the icons' rendering, the
    controls' icons, the mechanics' texts in other languages and the controls'
    CSS. Build-time facts that the compiler and the guide share stay files
    (`tokens.ts`, `site.md`, `icons.ts`); how things render is the adapter's.
  - **A core `<Icon>`:** icons are used across components, so blökkli owns
    `<Icon>`; the project gives the names (`icons.ts`) and their rendering (the
    adapter).
  - **`<Compare>`** for before and after, with the site's handle; `<Range>`
    stays the raw slider.
  - **Drift:** what the renderer can safely leave out is a warning, what can't
    be stored is an error (an icon the site removed no longer blocks every edit
    of a composition that names it).
- **The parts: one component per item, the triggers rendered by the widget**
  (the user, 2026-11-24). `<Tabs>` with `<Tab label="Samstag">…</Tab>`,
  `<Dialog label="Open gallery">…</Dialog>`: the widget renders the list, the
  buttons and the roles, so the structure can't be wrong; what it generates
  carries `data-part` (`list`, `trigger`, `panel`) and `data-state` for the CSS.
  Where a trigger is more than text (a lightbox's thumbnail, a tab with an
  icon), a named slot replaces `label`:
  `<Dialog><template #trigger><ParagraphImage … /></template>…</Dialog>`.
  - `<template #name>` only inside a mechanic, with the slot names its
    definition declares (`trigger` for `Dialog`, `Popover`, `Tab`, `Slide`, …);
    the renderer checks them again.
  - A trigger renders inside a `<button>`, so its slot takes no interactive
    content (`<a>`, `<ParagraphLink>`, a mechanic with a trigger): refused by
    the compiler. The parse check before writing doesn't catch it, the parser
    doesn't move an `<a>` out of a `<button>`; it's invalid for assistive
    technology only.
  - Not chosen: text-only triggers (no thumbnail could open a lightbox);
    compound parts placed freely (`TabsTrigger`, `TabsPanel`, and a list part
    for `role="tablist"`).
- **Inactive panels are hidden by a rule of the module, which the composition
  can override** (the user, 2026-11-24, after the second model test). The module
  stylesheet hides them with
  `:where([data-part='panel'][data-state='inactive']) { display: none }`, for
  `Tabs` and `Choice`; no `hidden` attribute. Tabs work without any CSS of the
  agent's, and tabs that become columns on wide screens are one container query
  in its CSS (show the panels, hide the list), so content is never written
  twice. Without it, the test's agent wrote all three days twice, as a `<Tabs>`
  and as columns, swapped with `display: none`.
  - Cost: above the switch, the panels keep `role="tabpanel"` and point at
    hidden tabs, as in any component that switches with CSS.
  - Pitfall: any `display` on a panel's class (`.day { display: grid }`)
    outweighs the rule and shows the inactive panels too. The guide says to
    style an element inside the panel, or select `[data-state='active']`; the
    compiler knows which classes are on panels, so it could warn.
  - **Heads of the columns are written again in the panels** (the user,
    2026-11-24, after the rerun of the programme test). A trigger is a tab, not
    a heading, so above the switch the list stays hidden, and each panel has its
    head again, as a heading the agent writes, hidden below the switch. It's the
    one thing the guide allows twice: a few words, and only one of the two
    copies is ever displayed (the trigger below the switch, the heading above
    it). Cost: a renamed head changes in two places, which the tool can't check.
    Not chosen: the mechanic rendering the `#trigger` slot again in its panel
    (`data-part="heading"`: a `<div>`, since the mechanic doesn't know the
    level, and a placed paragraph or an id in the trigger would be in the page
    twice); the list kept visible as the columns' heads (the rerun's agent did
    it with a subgrid: focusable tabs, announced as tabs, over panels that are
    all shown).
  - Not chosen: the agent hiding the panels itself (a `<Tabs>` without that rule
    shows every panel, and its triggers seem to do nothing); a prop for the
    width where tabs stop (`<Tabs until="md">`: the server doesn't know the
    width, the layout is CSS anyway, and only the roles would switch, after
    hydration); no switch at all (an editor asks for it, and the agent writes
    the content twice again).
- **No `<Accordion>` or `<Disclosure>`:** plain `<details>`/`<summary>` in the
  markup do it without script (open and closed, keys, roles); `name` makes a
  group exclusive (Chrome 120, Safari 17.2, Firefox 130), and the agent can
  animate the height in CSS (`::details-content`). The editor opens every
  `<details>` in a composition while editing, so every panel can be reached.
- **Reveals are scroll-driven CSS, not `<InView>`** (the user, 2026-11-24, after
  the fourth model test): `animation-timeline: view()`, the start state in the
  keyframes, inside `@supports (animation-timeline: view())`. A stagger is an
  offset in `animation-range` per `--i`, which the agent writes.
  - Why: a reveal through `<InView>` flashes. The server paints the content;
    when `data-inview` arrives (a frame after the element enters, or at
    hydration for what's in view at load), it jumps to the keyframes' start and
    fades in again: barely visible at the bottom edge, plainly for what's in
    view at load. A scroll-driven animation needs no script and no hydration, so
    what's in view at load is already at its end.
  - Costs: no animation where browsers don't have them (Chrome 115, Safari 26;
    Firefox plans them for 159, about December 2026,
    [intent to ship](https://groups.google.com/a/mozilla.org/g/dev-platform/c/uLZPrpA5Ic0),
    and MDN lists `animation-range` as missing there), which the guide's rule
    "complete without them" covers; the stagger follows the scroll, not time;
    scrolling back reverses a reveal, in the lower part of the viewport where it
    ran (with the guide's range, about its lowest third), so a reveal can't
    "stay".
  - **While editing:** the artboard moves the page with transforms
    (artboard-deluxe), not by scrolling, so a `view()` timeline doesn't follow
    it, and what lies below the first screen would stay at the keyframes' start,
    invisible. The editor turns scroll-driven animations off in compositions
    while editing, as it opens every `<details>`; the preview shows them.
  - **No `<InView>`** (the user, 2026-11-24): what was left of it, `data-inview`
    and `--progress`, a `view()` timeline gives in CSS, without script; a look
    that changes on `data-inview` would flash like a reveal. Scroll effects
    (reveals, parallax, progress bars) are CSS only (`view()`, `scroll()`), and
    browsers without them show the section without the effect. One mechanic less
    to write and test.
  - **A reveal doesn't stay** (the user, 2026-11-24, after the fifth model test:
    the Chronik brief asked that the moments stay once shown): accepted. The
    guide says reveals follow the scroll both ways; when a brief asks for one
    that stays, the agent says it can't. Not chosen: scroll-triggered animations
    (`animation-trigger: --t play-once` with
    `timeline-trigger: --t view() contain`, a timed animation that plays once,
    staggered with `animation-delay`): Chrome 145 only, experimental; the
    compiler would rename the trigger names, and two copies of a composition
    share them, which might make one trigger the other.
  - Not chosen: mechanics that don't animate what's already in view when they
    start; accepting the flash, with no reveals in the first sections;
    `<InView>` kept for state and for `--progress` in every browser.
- **`<CountTo>` and `<Countdown>` render on the client only** (the user,
  2026-11-24, after the fourth model test), as Nuxt's `<ClientOnly>` does: the
  exception to "the first state on the server".
  - `<CountTo>`: the server renders the final number with `visibility: hidden`
    as the fallback, so it holds its width and stays in the HTML. The client
    replaces it at 0 and counts when it's in view (at once for what's in view at
    load); under reduced motion it shows the number at once. Why: rendered on
    the server, the number jumped from 850 back to 0 at hydration, and the hero
    is always in view at load.
  - `<Countdown>`: the server renders its units at zero, hidden the same way;
    the client shows the time left from its first frame. Why: the seconds change
    between the server's render and hydration (a mismatch), and a page from a
    cache would show days already past. Amended in phase 5f (the user,
    2026-11-29): not the target date in a `<time datetime>`, which held the
    wrong space and whose attribute wouldn't match a duration in its content;
    the root is a `<span role="timer">`.
  - Costs: until hydration the number isn't visible, and screen readers get it
    only then; visitors without JavaScript, crawlers that don't run scripts,
    link previews and reader modes don't see it.
  - Not chosen: no counting for what's in view when the mechanic starts;
    counting in CSS (an integer custom property shown with `counter()`, which
    can't format numbers); dropping `<CountTo>`.
- **`<Countdown>`** (the user, 2026-11-29, phase 5f):
  - **The site's time zone is the composition adapter's** (`timeZone`): the
    agent writes the brief's local time (`to="2027-06-11T10:00"`), the compiler
    checks it and stores it as written (a `datetime` prop), and the countdown
    reads it in the adapter's zone in the browser. A site can take the zone from
    its config, and changing it needs no recompile; the server renders nothing
    that depends on it. Without one, the visitor's; an offset always wins. Not
    chosen: converting at compile time with a zone in the module's options (the
    compiler can't read the adapter, and a change would need every composition
    compiled again).
  - **Units from days down to `smallest`,** each with its number and the
    language's unit name from `Intl` ("1 Tag", "2 Tage"), `labels` long, short
    or none (two digits, the unit still there for screen readers). The time left
    is rounded up to the smallest unit, so it reads zero only at the end.
    Leading zero units are marked (`data-state="zero"`), never the last.
  - **The end:** `data-state="ended"`, and `#ended` in place of the units, text
    only: before the moment nothing in it renders, so a paragraph there couldn't
    be edited (a slot's `paragraphs: false`).
  - **A moment that has passed is a warning** that names today's date and says
    it's right when the event is over: the agent's prompts don't have the date,
    and the write tools tell it to fix warnings.
  - It ticks while editing.
- **Not chosen: `<Marquee>`** (the user, 2026-11-29: "a bit too cheesy").

Not chosen for now (2026-11-22):

- **Real JavaScript, as Canvas does it,** behind an opt-in per project and a
  permission (many projects already let some editors write `<script>`): the
  author is an agent that reads content it didn't write, and it makes mistakes
  without bad intent (a slider it starts and never destroys). It would need a
  person to approve every script change, a compile route that signs scripts only
  for that permission, and scripts that run only in the browser: server
  rendering runs `<script setup>`, next to the signing key.
- **Checking JavaScript:** a denylist can't work (`window['fe' + 'tch']`, any
  prototype's functions, requests to the site itself with the editor's session,
  which no CSP stops). An allowlist of syntax and names on the syntax tree is
  possible, but then the checker is the boundary (Google's Caja, archived in
  2021; Figma left its Realms shim after an escape was reported in 2019).
  Running the code at write time (QuickJS on the server) only shows what one run
  did.
- **QuickJS in the browser** (Figma's sandbox since 2019): 367 KB, too much for
  a public website.
- **A sandboxed iframe:** no page CSS inside it. Parked for code that draws
  frame by frame (generative art, games, physics), where the page's CSS hardly
  matters.

**Inventory** (2026-11-22): what the test page and the patterns clients ask for
need.

The test page has no interactivity: the mockup only has a hover state. Its
compositions use CSS that a mechanic would make work in every browser: three
scroll-driven animations (`animation-timeline: view()` in the intro, the parade
and the chronicle), which not every browser has. The hero's entrance animation
and the hover transitions (programme, parade, "Mitmachen", info) are plain CSS.
Candidates it didn't use: tabs for the programme's three days on narrow widths,
the three "Mitmachen" cards as slides, the hero's figures counting up.

| Mechanic                                                                                             | Gives out                                                           | Patterns                                                                                          |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| One at a time (previous/next, loop, swipe; follows a scroll-snap track; no autoplay, see `<Slides>`) | `data-state` on triggers, panels and slides; `--index`, `--count`   | tabs, sliders and carousels, rotating quotes, steppers, image switchers, a filter by one category |
| Open or closed (one or many)                                                                         | `data-state`                                                        | accordions, "show more", menus, dialogs, lightboxes (with one at a time)                          |
| On or off, many at once                                                                              | `data-state` on each toggle                                         | filters by several categories (with `:has()`)                                                     |
| Steps (the step at a line across the viewport, at any depth inside)                                  | `data-state` on the steps; `--index`, `--count` (phase 5d)          | scrollytelling: a sticky visual that changes with the text beside it, progress, a sticky contents |
| Pointer                                                                                              | `--x`, `--y` (0–1 inside the element)                               | spotlights, tilting cards, magnetic buttons, gradients that follow the cursor                     |
| Range (a native `<input type="range">`, a scale of its own)                                          | `--value` (0–1)                                                     | reveals by dragging, a scale of years                                                             |
| Compare (before and after, the site's handle)                                                        | `--value` (0–1)                                                     | before/after comparisons                                                                          |
| Count to                                                                                             | the number, formatted for the language; `--progress`                | figures that count up ("850 Jahre")                                                               |
| Countdown                                                                                            | the units, in the language's words; `--days`, `--hours`, …; `ended` | a countdown to the festival, a deadline                                                           |

**Overlays on purpose** (the user, 2026-11-23, review finding 14): the
containment exists so that nothing in a composition covers the whole page (a
fixed element stays inside it; since 2026-12-06 what sticks out of its box
shows), and a lightbox, a video in a modal or a "read more" overlay must do
exactly that. Two mechanics of ours put content in the top layer, which escapes
the containment:

- **`<Dialog>`:** a native `<dialog>` opened with `showModal()`, for lightboxes
  and modals. Its root is a `<div>` with the trigger and the `<dialog>`: a
  `<dialog>` closes an open `<p>`, so the nesting check keeps it out of one.
- **`<Popover>`:** the `popover` attribute, for tooltips and menus. The mechanic
  renders the trigger and the popover and links them itself (`popovertarget`
  with an id from `useId()`, safe when rendered on the server): no id of the
  agent's. Its root and the popover are `<span>`s, so it stands in running text;
  the nesting check refuses a block in it there.

The guards:

- they only open on a click on their trigger inside the composition, never on
  load or by a timer: a composition can't cover the page unasked;
- Esc always closes them (native), and a dialog gets a close button of ours; the
  agent's CSS can hide it (it's inside the wrapper), even by accident, and
  iPhones have no Esc: accepted, the guide mentions the close button (the user,
  2026-11-24, second review, finding 9). Not chosen: guard rules in a `@layer`
  of ours with `!important` (the agent can't write `@layer`; no agent `style` on
  the `<dialog>` and the button). A click on the backdrop closes a dialog too,
  in every browser, by the mechanic's own check (the user, 2026-11-27, phase 5c:
  what a lightbox does; `closedby="any"` isn't in Safari): a convenience, not
  one of the guards, since the agent's CSS decides the box;
- a closed dialog or popover stays hidden: the module's rule with `!important`,
  since the agent's `display` on one would show it for good, inside the
  composition (phase 5c);
- the content is composition markup, which the agent styles (`::backdrop`
  included). Once clicked, it could imitate the site's login or a cookie banner:
  accepted, whoever writes compositions is trusted by their permission (as in
  review finding 7);
- in the editor, the content stays reachable for editing: a modal or a popover
  would cover the editor's canvas and toolbar, so both show inline after their
  trigger, closed at first; once the composition is selected, the trigger shows
  and hides them, as Tabs and Slides switch (the user, 2026-11-27, phase 5c).
  Not chosen: always open inline, like `<details>` (a grid of lightbox
  thumbnails would get each full image in between).

Not chosen: no overlays (lightboxes only from the project's components); a
dialog without popovers.

Not covered:

- **Video that plays in view or on hover:** a prop of the project's video type,
  not a mechanic.
- **Forms, search, live data, maps:** they send requests; components of the
  project.
- **Frame-by-frame drawing** (generative art, games, physics, WebGL): the parked
  sandbox.
- **Free dragging and sorting.**

### For the editor

- **Editing inside the composition:** the child paragraphs are real blocks (see
  "Decisions"). The structure's own parts (primitives, HTML, plain texts) change
  only through the agent; editing them by hand isn't needed for now (see "For
  now the editor doesn't adjust either"). Before: virtual blocks were the
  recommendation, a layer around the adapter that turns the document into blocks
  for the editor and folds their changes back into one update of the
  composition.
- **Dropping into a composition:** none for now (see "The children stay where
  the markup puts them"); dropping media on a child's own field works. Open
  places that take a drop can come later.
- **Children without a place** (the user, 2026-11-24): a child that no tag
  refers to renders nothing, and the tools' next write deletes it (the mutation
  carries the whole state, and Drupal deletes the children missing from it); a
  tag whose child was deleted renders nothing. Editors can't change the
  structure (see "The children stay where the markup puts them"), so both only
  come from writes past the editor and the tools. Not chosen: a notice in the
  editor; showing such a child at the end of the composition.
- **What editors adjust:** with styling in CSS, the parts have few options left.
  For now only the placed paragraphs (images, links with their labels); plain
  texts and styling are the agent's (see "For now the editor doesn't adjust
  either"). The texts become editable with `texts.md`.

### Content

- **Translations:** a composition's words are texts of the paragraph, by key,
  translated and outdated per text (`texts.md`, phases 1 to 5 built; phase 6,
  fragments, open).
- **Rich text:** the markup's own `<strong>`, `<a>` and the like (see "Plain
  text in the markup").
- **Links: internal ones are placed link paragraphs** (the user, 2026-11-24):
  `<ParagraphLink key="baden" link="entity:node/123">Find a bathing spot</ParagraphLink>`,
  a child of the project's link type like an image. Drupal keeps the reference
  in `field_link` (`entity:node/123`), resolves the current alias on output and
  counts it in entity usage; the label between the tags is `field_title`,
  translatable and edited inline. The type's component for compositions renders
  only the `<a>`, phrasing content, so a link can sit inside a sentence.
  - **`link` takes any link URI the project's field allows** (the user,
    2026-11-24, after the second model test), as the agent's other tools do
    (`add_paragraphs`): an entity from **search_content** (`entity:node/123`,
    `entity:taxonomy_term/7`, a `commerce_product`), a media item from
    **search_media** (`entity:media/405`: the programme's PDF), `internal:/…`,
    `https://…`. What a media link points at (the file, its page) is the
    project's link type's, as everywhere else on its pages. Before: a page's
    path (`/de/baden`), which left documents without a way in.
  - **`<Button>` goes:** every button is a link paragraph, styled by the
    project.
  - **`<a href>` is only for anchors** (the user, 2026-11-24): `href="#…"`, with
    a fragment of the id pattern. Every other link (internal, external,
    `mailto:`, `tel:`) is a `<ParagraphLink>`, and the error for any other
    `href` points to it.
    - Editors can change and translate every link, the project's link type
      renders them all alike (its external links, its icons), and an internal
      one can't break when an alias changes (no linkit in the markup).
    - The markup holds no URLs: the renderer checks `href` against the fragment
      pattern instead of `sanitizeUrl`, and `<a>` loses `target`.
    - Before (earlier the same day): internal `href`s refused, anchors and
      external URLs plain.
  - Before: `<Button>` as a primitive and plain `href`s for every link
    (2026-11-23), with `entity:` in the markup for later, which Drupal can't
    resolve: it doesn't read the signed string (second review, finding 7). Not
    chosen: `<Button>` kept for anchors and external URLs; internal `href`s
    allowed, with the guide preferring the link paragraph.
