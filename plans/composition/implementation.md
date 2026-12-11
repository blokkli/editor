# Compositions: the implementation

How the POC becomes the feature that `README.md` decides. The order is the
agreed one: token and permission, compiler, renderer, tools, mechanics, sandbox.
Each phase names what it replaces, the files, the tests and when it's done. The
decisions are referred to by their bullet's name in `README.md`.

The guide that the model tests checked is `model-test/guide.md`, with the four
briefs next to it (hero, programme, "Mitmachen", Chronik). It is the template of
the generated guide (phase 4) and the test for every change to it: one Sonnet
agent per brief, reading only the guide and the brief.

## Ground rules

- **No compatibility with the POC** (POC: no migrations). The POC's options
  (`{ version: 2, source }`) aren't read and render nothing; the sandbox's
  compositions are recreated as seeded content (phase 6). "Nothing stored goes
  blank" applies from the first format the rewrite writes.
- **Between phases 2 and 3 compositions don't render** (the stored format
  changes before the renderer reads it). Nothing outside the feature depends on
  them.
- **Bundle size:**
  - the compiler, postcss and the signing key stay on Nuxt's server;
  - the browser gets the renderer, the tree check (the shared lists, about 4 KB)
    and WebCrypto, which is native;
  - the composition paragraph's component is async, so a page without a
    composition loads none of it;
  - each mechanic is its own async chunk, the shared "one at a time" engine one
    more;
  - the guide and the tools only load in the editor.
- **Code both sides use goes in one place,** `runtime/shared/`: the element and
  attribute lists, the id pattern, the format's types, the tree check, the
  version converter. The compiler and the renderer import it; nothing is copied.
- **Tests where the safety is,** nothing more:
  - unit tests for the token, the compiler's refusals and scoping, the signature
    and the renderer's tree check;
  - one agent E2E test for the path from writing to rendering;
  - the rest is tried in the sandbox.
- `bun run verify` passes at the end of every phase.

## 1. Token and permission

Done on 2026-11-24 (the submodule's branch `compositions`, nothing committed).

Replaces `getAgentAuthToken` / `paragraphsBlokkliAgentToken` outright ("Replaced
outright"). One token per purpose ("One token per purpose"); the compile route
only for "write compositions" ("A permission of its own for compositions").

- **blökkli core:** a server helper both modules import (the agent's route, the
  compile route), moved from `agent/runtime/server/helpers/security.ts`:
  - `validateAuthToken(token, secret, purpose)`:
    `<timestamp>:<nonce>:<purpose>:<hmac>`, the HMAC-SHA256 of the first three
    parts, valid for five minutes, compared timing-safe;
  - the formats without a purpose are refused;
  - the runtime config `blokkli.authSecret` (`NUXT_BLOKKLI_AUTH_SECRET`)
    replaces `blokkli.agent.authSecret`;
  - `SessionManager` keeps its one-time check and asks for the purpose `agent`.
- **The adapter:** `getAuthToken?(purpose: string): Promise<string | null>`
  replaces `getAgentAuthToken`. Its callers:
  - `agentProvider.ts`;
  - `delegate_text_rewrite/useFieldRewriteStream.ts`;
  - `web_fetch`;
  - the types in `agent/runtime/shared/types.ts` and `features/agent/types.ts`;
  - the mock playground's adapter (`playground/app/blokkli.editAdapter.ts`);
  - `docs/modules/agent/adapter.md` and `quick-start.md`.
- **The Drupal adapter:** `getAuthToken` through
  `paragraphsBlokkliAuthToken(purpose:)`, in
  `src/modules/drupal/graphql/features/`.
- **Drupal** (`paragraphs_blokkli`, the submodule's repository):
  - the mutation `paragraphsBlokkliAuthToken(purpose: String!): String` in
    `paragraphs_blokkli_graphql` (the base module has no GraphQL), from
    `GenerateAgentToken` (the agent module's producer goes);
  - each module registers its purposes with their permission
    (`hook_paragraphs_blokkli_auth_token_purposes()`): `agent` with "use
    paragraphs blokkli agent" (`paragraphs_blokkli_agent`), `composition` with
    "write blokkli compositions" (a new submodule,
    `paragraphs_blokkli_composition`, the user's choice, 2026-11-24);
  - an unknown purpose, one without the user's permission, or no secret gets
    `null`;
  - the secret moves to `paragraphs_blokkli.settings:auth_secret`, a field of
    the core settings form; the agent's settings form goes; no migration of a
    stored secret (the user, 2026-11-24);
  - the editor permission `write_compositions` is an alias of the current user's
    `hasPermission(permission: "write blokkli compositions")`, in
    `PERMISSION_FIELDS` and in core's `UserPermissionMap` (the composition
    module isn't in every program the Drupal adapter is checked in).
- **Sandbox:**
  - `settings.php` sets `paragraphs_blokkli.settings:auth_secret` from
    `NUXT_BLOKKLI_AUTH_SECRET`, renamed from `NUXT_BLOKKLI_AGENT_AUTH_SECRET`;
  - the list of secrets in `.ddev/config.yaml`;
  - you set the new name with `ddev dotenv set`;
  - `paragraphs_blokkli_composition` enabled;
  - "write blokkli compositions" goes to the editor role (Anna Keller), not to
    the restricted editor (Jonas Weber), the head of department or the
    translator, then `ddev drush cex`;
  - CI's environment (`.github/workflows/ci.yml`) and the playground's `.env`
    get the new name.
- **Tests:**
  - `security.spec.ts` moves with the helper and gets the purpose (another
    purpose refused, expired, tampered, the old formats refused);
  - in the submodule, one kernel test: the token only for a purpose whose
    permission the user has.
- **Done when:**
  - the agent connects with `getAuthToken('agent')`;
  - a token for `composition` doesn't open the WebSocket;
  - Jonas gets `null` for `composition`.

## 2. Compiler

Done on 2026-11-25. Decided with the user that day:

- a token is reusable within its five minutes (the route keeps no state);
- the source limit is 128 KB;
- the component contract (props, slots, `parent`, `children`, trigger content)
  is defined and checked now, with fixture definitions in the spec; the
  definitions themselves (Icon in the new format, the mechanics) and their
  collector come in phase 5, so until then the route knows no components;
- token definitions get their resolved values (`cssValue`) and their group a
  `kind`, in `tokens.ts`, for the raw-value warnings.

Paragraph tags are `Paragraph` and the type (`ParagraphImage`), and the children
template records each type's root element (`rootTag`), which keeps links out of
triggers. The app's root and teleport ids come from the server template
`composition-server`. The compiler's own lists are in `runtime/shared/`
(`markup.ts`, `format.ts`); the POC's `runtime/helpers/markup.ts` stays for the
POC's renderer and tools until phases 3 and 4 replace them. Until then the
renderer and the tools get a 401 from the route.

Replaces `runtime/server/compile.ts` (1,392 lines, a POC) with small modules
under `runtime/server/compiler/`. Each refusal says what to use instead, with
its line ("Friction for the agent").

- **`parse.ts`:**
  - splits the source into the markup, `<script setup>` and `<style>`;
  - unwraps a single `<template>` at the top;
  - refuses a source over the size limit ("Limits").
- **`constants.ts`:** `<script setup>` holds only `const name = <literal>`,
  parsed with `@babel/parser`. Constants are copied into objects without a
  prototype; `__proto__`, `constructor` and `prototype` are refused as keys
  ("Checked as it's stored").
- **`tree.ts`,** from Vue's `parse()`:
  - **HTML elements:** `ALLOWED_ELEMENTS` with the global and their own
    attributes.
  - **Ids:** `ID_PATTERN`, and the reserved ones refused (`bk-`, `blokkli`, `v-`
    and a digit, the Nuxt app's `rootId` and `teleportId`).
  - **`<a>`:** `href` only a fragment, no `target`.
  - **What's refused,** each with its alternative (the list under "Refused"):
    `v-for`, `v-if`, `v-show`, event handlers, expressions, dynamic attribute
    names.
  - **Values:** `{{ name }}` and bindings resolved to the constant, its member,
    or the inline literal.
  - **Placed paragraphs:**
    - **The tags:** a `Paragraph…` tag is a child node of a promoted type. `key`
      is required and unique within the composition; the other attributes are
      fields. A link's label between its tags is its `field_title`.
    - **What passes to the paragraph's root:** its `class`, and an `id`.
  - **Primitives and mechanics:**
    - **Props and slots:** props are checked against the definitions.
      `<template #name>` is only allowed inside a mechanic that declares that
      slot.
    - **Triggers:** only phrasing content, nothing interactive inside.
  - **Styles:**
    - **How it's stored:** `style` and `:style` become property and value pairs,
      one declaration per entry.
    - **The checks:** each pair is checked like a declaration of the `<style>`
      block, and its names are renamed with the scope.
- **`css.ts`,** postcss and postcss-selector-parser:
  - **At-rules:** only those in the allowlist.
  - **Functions:** checked after vendor prefixes are stripped (`-moz-element(`).
  - **Values and properties:** `content` takes only `""` and `counter()`, and
    the refused properties are refused (`view-transition-*`).
  - **Selectors:** no ids, no escapes, none that is empty or starts with a
    combinator.
  - **Scoping:** every selector gets the prefix `[data-bkc="…"] `.
  - **Renaming:** the names that are global on the page are renamed with the
    scope: keyframes, counters (not `list-item`), anchors, timelines.
  - **The last check is structural:** the scope attribute, a descendant
    combinator, a compound that isn't empty.
  - **The output** is normalised and stored as rules (`selector`,
    `declarations`, inside their at-rules), not as a string ("Nothing stored
    goes blank").
- **`warnings.ts`:** what the tool returns with a write that succeeded: raw
  values equal or close to a token ("Raw values warn"). The warning about
  `display` on a class that's on a panel needs the mechanics' parts: it moves to
  phase 5.
- **`scope.ts`:** FNV-1a (32 bits) of the normalised source ("The scope comes
  from a hash of the normalized source").
- **`sign.ts`:**
  - **What's signed:** `compiled` is one string:
    `{ version, scope, source, tree, css }`.
  - **How:** ECDSA P-256 with SHA-256, `dsaEncoding: 'ieee-p1363'`.
  - **What's stored:** `{ compiled, signature, kid }`. The `kid` (the first 8
    bytes of the SHA-256 of the public key) lets the renderer pick its key and
    revoke one.
  - **The private key** is the runtime config's
    `blokkli.composition.privateKey`, from an environment variable.
- **The route** `POST /api/blokkli/composition/compile`:
  - takes the token with the purpose `composition` and `{ source }`;
  - returns `{ value, warnings }`, or `{ errors }` with lines.
- **A key script** (`bun run composition:keys`): makes a key pair and prints the
  two environment variables, the private key and the public key's entry for the
  list.
- **Dependencies:** `postcss`, `postcss-selector-parser` and `@babel/parser`
  become dependencies of the package; `@vue/compiler-dom` is one already.
- **Tests:** one spec, a table of sources and what comes back:
  - every refusal under "CSS" and "Refused", with its message and line;
  - the escapes the reviews found (`-moz-element(`, an empty selector, `~ .x`,
    `url()`, `@import`, a reserved id, `href="javascript:…"`, `__proto__`);
  - the scoped and renamed CSS of two sources, as inline snapshots;
  - signing, then verifying with WebCrypto.
- **Done when:** the route compiles the four model-test outputs, and refuses
  without the token.

## 3. Renderer

Done on 2026-11-26. The shared code is `runtime/shared/` (`verify.ts`,
`convert.ts`, `check.ts`, `placement.ts`, `styles.ts`, and `css.ts` with the
declaration check the compiler now imports). Decided with the user that day:

- three sandbox pieces of phase 6 came here, where the renderer needs them: the
  image component covers its root with the crop's width and height, the Title
  and Text components for compositions are gone (no `as`), and the CSP has
  `style-src-attr 'unsafe-inline'`;
- the module's own rules are written at runtime from the tokens, one `useHead`
  style per page, not by a build template (it would have to evaluate `tokens.ts`
  with jiti);
- the template with the app's ids is `composition-config`, for both contexts.

The POC tools keep their own `compileOnServer` until phase 4 (they still get a
401).

Rewrites `CompositionRenderer`, `CompositionNodes` and `useCompiledComposition`
("Rendering", "The renderer checks the tree again").

- **Verifying:**
  - **How:** `crypto.subtle.verify` (ECDSA P-256, SHA-256), in the browser and
    in Node.
  - **The keys:** from the public runtime config:
    `blokkli.composition.publicKeys` (a list of `{ kid, spki }`) and
    `revokedKeys`.
  - **Where:** in `useAsyncData`, keyed by the signature, without a request.
  - **Caching:** a result is cached per signature, so copies verify once.
- **What renders** ("Nothing stored goes blank"):

  | Stored output                       | What renders                                                                  |
  | ----------------------------------- | ----------------------------------------------------------------------------- |
  | Verified                            | The tree and the CSS                                                          |
  | Signed with a revoked key           | The tree only                                                                 |
  | No key verifies it                  | Nothing; permitted editors are offered "Compile again"                        |
  | Newer than the renderer             | Nothing; the editor says to reload                                            |
  | Older                               | Converted when read (`runtime/shared/convert.ts`, empty at the first version) |
  | No `crypto.subtle` (an http origin) | Nothing, a console warning, and a message in the editor                       |

- **The tree check** (`runtime/shared/checkTree.ts`): the list under "The
  renderer checks the tree again", against the current definitions; anything
  else is dropped. The CSS is written from its rules, leaving out what a
  denylist names (empty at first).
- **Applying the CSS:**
  `useHead({ style: [{ key: scope, textContent, nonce }] })`. In the browser,
  the nonce comes from `document.querySelector('[nonce]')?.nonce` ("Applied as a
  `<style>` with the page's nonce").
- **The module's stylesheet,** once per page and not signed, generated by a
  build template from the definitions:
  - the wrapper: `contain: layout paint`, `container-type: inline-size`,
    `anchor-scope: all`;
  - the reduced-motion rule;
  - `:where([data-part='panel'][data-state='inactive']) { display: none }`;
  - the tokens' custom properties.
- **Children:**
  - each child node renders as a `BlokkliItem`; its class, its id and
    `data-bkc-child` go to its root;
  - `useCompositionChild()` gives `{ key, placement }`, the placement computed
    now from the stored `imageStyle` and the current layout ("The project's
    definitions stay out of the signed output").
- **Primitives and mechanics** come from the build's registry, as async
  components.
- **While editing:**
  - every `<details>` renders open;
  - the CSS is written without `animation-timeline`, `animation-range`,
    `view-timeline-*` and `scroll-timeline-*`. A scroll-driven animation then
    has no duration and ends at its end state at once;
  - the mechanics' editing behaviour comes in phase 5.
- **The editor's checks:**
  - at start, the probe for `style-src-attr` ("The editor probes for it"), with
    a message;
  - the message for an http origin.
- **The options overlay** (`SourceEditor.vue`):
  - it becomes a read-only view of the source (from `compiled`);
  - "Compile again" appears for users with `write_compositions` when the
    signature doesn't verify or the key is revoked;
  - "Compile again" goes through the route and the one mutation.
- **Tests:** `checkTree` on a tampered tree:
  - `<script>`, `onclick`, `href="javascript:…"`;
  - an unknown prop;
  - a `style` value with `;` or `url(`;
  - an id from the reserved list.

  Also the outcomes of the table above.

- **Done when:**
  - a signed output renders on the server and in the SPA, with styles, and with
    no CSP violation in a build;
  - a changed byte renders nothing.

## 4. Tools

Done on 2026-11-26. The helpers are `runtime/agent/` (`composition.ts`,
`tags.ts`, `source.ts`, `children.ts`, `nesting.ts`, `declarations.ts`,
`html.ts`, `guide.ts`, `write.ts`), the compile call with its token
`runtime/helpers/compile.ts` (the source overlay uses it too). Decided with the
user that day:

- the placed paragraphs' current values come with the edit state, no request of
  their own: `droppableFieldValues` has a reference field's target IDs and a
  link field's URIs (`fieldValue.getDroppableFieldIds()`), `textFieldValues` the
  labels;
- `update_composition` is in `paragraphs_blokkli_composition` (with a kernel
  test), and the Drupal adapter has `updateComposition`; the sandbox's override
  is gone;
- three sandbox pieces of phase 6 came here: the link component for compositions
  with `field_paragraphs` taking `image` and `link`, the guide's site part
  (`site.md`, the text sizes' `properties` in `tokens.ts`), and the header
  "None";
- the keys for CI stay in phase 6: until then the composition E2E test skips
  itself on GitHub;
- hero and programme use `<CountTo>` and `<Tabs>`, so they're written in phase
  5; "Mitmachen" and the Chronik are written here, in the E2E test.

The compiler also returns each node's line (`lines`, unsigned), for the nesting
check's messages. The guide and the children are built from plain inputs, so the
unit tests need no build files.

Rewrites `composition_helpers.ts` (594 lines) and the five tools around the
route, with one new tool.

- **The token and the compile call:**
  - the token is `getAuthToken('composition')`, fetched again when it's older
    than four minutes;
  - `compile(source)` gives the value and its warnings, or the errors.
- **Availability:**
  - `isAvailable(app)`: the user has `write_compositions`;
  - `requiredAdapterMethods`: `getAuthToken`, `addNewBlocks`,
    `updateComposition`;
  - without them the agent never sees the tools ("The editor knows whether the
    user has it").
- **The tools:**
  - `get_composition_guide`;
  - `get_composition`: the source from `compiled`, with the children's current
    values in their tags (`media`, `link`, a link's label);
  - `create_composition`;
  - `edit_composition`: replaces a snippet in the source;
  - `update_composition`;
  - new, `get_composition_html`: the children's rendered HTML from the canvas,
    without the editor's attributes, texts shortened ("A tool of its own returns
    the rendered HTML").
- **Before a write:**
  - the parse check: the assembled HTML, parsed with `DOMParser` and compared; a
    difference refuses the write with the node's line ("The tools parse the
    result again before they write");
  - `CSS.supports` for each declaration, as warnings ("Values").
- **The children:**
  - `ParagraphImage` sets `field_media`;
  - `ParagraphLink` sets `field_link` (the URI) and `field_title` (the label);
  - the key goes in `bkCompositionKey`; a child keeps its UUID by its key;
  - children no tag refers to are deleted by the one mutation.
- **Translating mode:** the composition tools don't write (the plain texts are
  the same in every language). A link's label changes through the agent's text
  tools, like any field.
- **The guide,** generated from `model-test/guide.md` as the template, with
  these parts generated:
  - the elements and attributes, from the shared lists;
  - the paragraph tags, from the promoted types and each component's template
    (its root, tags and classes, extracted at build time);
  - the mechanics, from their definitions;
  - the icons;
  - the tokens with their descriptions and the type table (`tokens.ts`);
  - the breakpoints and the layout.

  The site's own part is a file of the project, `blokkli/composition/site.md`:
  its base styles, focus rings, its place on the page and the headings'
  exception. The skill (`skills/composition.ts`) shrinks to a pointer to the
  guide.

- **The agent module:** `get_page_structure` lists the host's options ("The
  page's header can be left out").
- **Test:** one agent E2E test that bypasses the model (the `agent-e2e-testing`
  skill):
  - `create_composition` with an image and a link: the page renders it, and both
    are placed blocks;
  - an `<a href="https://…">` is refused, with the error pointing to
    `<ParagraphLink>`.
- **Done when:** the E2E test passes, and the four model-test sources write as
  they are (hero and programme in phase 5, with their mechanics).

## 5. Mechanics

Replaces the primitives' class templates. blökkli ships the mechanics; projects
register their own under the same contract ("Headless mechanics", "Our own,
minimal"). In two steps (the user, 2026-11-27): the foundations with the first
mechanics, then the rest.

### 5a. The foundations, Tabs, CountTo and Icon

Done on 2026-11-27. Decided with the user that day:

- **The first mechanics are `<Tabs>` and `<CountTo>`,** the two the leftover
  model-test sources use (the programme and the hero). Tabs brings the shared
  engine, CountTo the client-only case.
- **`<Icon>` is the sandbox's own component,** the test of the project's side of
  the contract. Its names are every symbol of the sprite (`allSymbolNames` of
  `#nuxt-svg-icon-sprite/runtime`, which Nitro gets too), so the list never
  drifts. The agent learns them from the guide and from the compiler's error.

What came of it:

- **The contract** (`runtime/types.ts`): `defineCompositionComponent(tag, …)`
  with the props, slots, `parent`, `children`, the root element (`root`, for the
  nesting check and the guide) and `panel` (its class is on a panel). The
  agent's text is a `guide.md` beside the definition: the definitions reach
  every page, the guide only the editor.
- **The render contract:** the props with the definition's defaults, the slots
  as Vue slots, and for a component with `children` (Tabs) the children as
  `items`, data it renders itself (`<ItemSlot :render>` renders a slot). So the
  triggers come before the panels on the server. A child (Tab) has no render
  component.
- **Collected** by the `CompositionCollector` (`components/<Tag>/` with
  `definition.ts`, `render.vue`, `guide.md`, from blökkli's
  `runtime/blokkli/composition` and the project's directory; the project's
  replace blökkli's). The templates: `composition-definitions` (both, eager),
  `composition-components` (app, one async chunk each), `composition-guide` (the
  texts).
- **Tabs** follows the WAI-ARIA tabs pattern with automatic activation (an arrow
  key shows its tab): a roving tab stop, `aria-selected`, `aria-controls`,
  panels with `aria-labelledby` and `tabindex="0"`, ids from `useId()`. The
  engine (`runtime/mechanics/oneAtATime.ts`) gives the first index and the keys'
  targets, arrows swapped from right to left. In the column layout every panel
  is a tab stop: accepted.
- **CountTo** renders the final number hidden on the server and at hydration,
  then counts after `onMounted`, in the provider's language; at once while
  editing and under reduced motion.
- **The renderer's check drops a component whose required prop doesn't pass**
  (an `<Icon>` whose symbol the sprite no longer has): it renders nothing,
  instead of breaking the page.
- **The warning about `display` on a panel's class** is in `css.ts`, outside
  `@media`/`@container`, unless the compound selects `[data-state]` or a
  pseudo-element.
- **The compiler's messages and the guide name only the components there are**
  (the mechanics with state, `<Icon>` only where a project has one).
- **The editor:** its canvas takes every click, so the composition feature
  passes a click on a trigger (`[data-bkc] [data-part='trigger']`, which the
  agent can't write) on to it. The keyboard is tried on the public page.
- **The agent's nesting check** writes a component as its root, a trigger slot
  inside a `<button>`, and compares the text per slot.
- **Removed:** the layout primitives and `button`, the class templates, the
  safelist and the `@source` line, the token fields only they read (`rootClass`,
  the breakpoints' `variant`, `swatch`). With them went the `jiti` lint error
  and the typecheck:build failure.
- **Sizes:** in `README.md` ("Our own, minimal").

### 5b. Slides and Choice

Done on 2026-11-27. The other two widgets on the engine; the rest of the
mechanics are 5c to 5f. Decided with the user that day: no autoplay, the
controls' texts built in, the module's rules for the track, the pager while
editing (`README.md`, "`<Slides>`").

- **The engine:** `keyTarget` takes `arrows: 'both'` (up and down too, for the
  radio group). `useOneAtATime` (`runtime/mechanics/`) holds the state and keys
  Tabs and Choice share.
- **`<Choice>`/`<Option>`:** the WAI-ARIA radio group pattern (`role=radio`,
  `aria-checked`, a roving tab stop, the arrows check), `label` required as the
  group's name, panels hidden by the module's rule.
- **`<Slides>`/`<Slide>`:** on the page, the scroll sets the index (an
  `IntersectionObserver` on the slides, the ends from the first and last slide
  fully in view); previous, next and the dots only scroll the track, by the
  rectangles (safe from right to left). The ends without `loop` are
  `aria-disabled`, not `disabled` (the focus would drop). A dot shows its
  slide's `#trigger`; `#prev`/`#next` take an icon. While editing, a pager.
- **The module's rules** skip what's inside a placed paragraph
  (`:not([data-bkc-child] *)`): a paragraph's component may use `data-part` too.
- **Clicks on the mechanics' buttons while editing** go through the core's
  `v-blokkli-clickable` (`docs/define-blokkli/clickable.md`): once the
  composition is selected, a click on a trigger, previous, next or a dot goes to
  it, and quick clicks aren't a double click on the block (which opens its
  source). A project that replaces a mechanic puts the directive on its buttons.
  The tabs of 5a hadn't worked in the editor (`elementsFromPoint()` on
  `mouse:up`, while the page takes no pointer events); the E2E test now clicks
  through the canvas.
- **The compiler** keeps whitespace in a named slot of a component with children
  (the space beside an icon in `#prev`).

### 5c. Dialog and Popover

Done on 2026-11-27. The two overlays, the only content of a composition in the
top layer (`README.md`, "Overlays on purpose"). Decided with the user that day:
closed while editing, the trigger showing them inline; a click on the backdrop
closes a dialog in every browser; a popover opens at its trigger without the
agent's CSS.

- **`<Dialog>`:** a native `<dialog>`, opened by `showModal()` on a click on its
  trigger. Root: a `<div>` with the trigger (`aria-haspopup="dialog"`) and the
  `<dialog>`, which holds our close button first (`data-part="close"`, `#close`
  for an icon; `showModal()` focuses it). The trigger names the dialog
  (`aria-labelledby`). The backdrop: a press and a release both on the dialog
  itself and outside its box, so a text selection dragged out of it doesn't
  close it. On `close`, the trigger gets the focus where the browser gave it to
  `<body>` (Safari doesn't focus a clicked button).
- **`<Popover>`:** the `popover` attribute and `popovertarget`, so it works
  before hydration (`onMounted` reads `:popover-open` for one opened by then).
  Root and popover are `<span>`s, for running text. Anchored by a name of its
  own on the trigger (`anchor-name`, `position-anchor`, inline): implicit
  anchors from `popovertarget` aren't in Safari and Firefox yet.
- **The module's rules:**
  - a closed dialog or popover is hidden with `!important`, since the agent's
    `display` on one would show it for good; a transition of `display`
    (`allow-discrete`) still runs;
  - both are centred with `margin: auto`, as the browser has them: the site's
    Tailwind reset (`margin: 0` on every element) put the modal in the corner;
  - a popover goes below its trigger (`position-area`, flipped where there's no
    room), under `@supports (position-area: block-end)`.
- **While editing:** a modal or a popover would cover the editor. Both show
  inline after their trigger, closed at first, and the trigger toggles them
  (`v-blokkli-clickable`). Inline styles keep them in the flow, without
  scrolling of their own (`mechanics/overlay.ts`), and the popover is a block.
- **The texts** of Slides and Dialog are in `mechanics/texts.ts`.
- **The compiler** answers `<dialog>`, `popover` and `popovertarget` with the
  mechanic's name.
- **Tests:**
  - the nesting check keeps a Dialog out of a `<p>`, and lets a Popover with
    phrasing content in;
  - E2E: while editing, both toggle inline and the dialog's placed image is a
    block; in the preview, the keyboard, Esc and the focus, the backdrop, and
    the popover under its trigger (Chromium).
  - `pointAt` waits for the artboard to stop moving: a click during its scroll
    missed the button.
- **Sizes:** in `README.md` ("Ours, measured").

### 5d. Steps, Pointer and Range

Done on 2026-11-28. Three mechanics that give out custom properties for the
agent's CSS. Decided with the user that day: Steps serves a range of patterns
(an image per step, one graphic that changes, a progress bar, the active text, a
sticky table of contents), not one; no `--progress`; Pointer's values stay where
the pointer left; Range takes a scale of its own.

- **`<Steps>` and `<Step>`:** any markup between the tags of `<Steps>`, with
  `<Step>`s at any depth inside (a column, an `<li>`). The step whose top has
  crossed a line across the viewport (`offset`, 0.5 by default) is active:
  `data-state` on each step, `--index` and `--count` on the root, for everything
  inside it. A visual compares its own `--i` with `--index`.
  - **"Somewhere inside":** a definition's `inside` (`Step` in `Steps`). The
    compiler refuses a Step outside its Steps or inside another Step, and a
    Steps with no Step written inside. The renderer counts the steps of a Steps
    in document order before its slots render (`shared/inside.ts`) and passes
    each Step its `index` and the Steps the `count`: the server renders the
    first state, before the steps' setup runs. A nested Steps has its own.
  - **The line:** an `IntersectionObserver` with a root of no height at the line
    (`root: document`, whole percentages) sees a step's edge cross it. While the
    root is near the viewport, scroll events catch the jumps it can't see (from
    above the first step to below the last, Home, an anchor, a restored
    position), and a `ResizeObserver` catches steps that get a box (a tab or a
    dialog opening). A step without a box doesn't count.
  - **While editing it stays on its first step** (the user, 2026-11-28, after
    the agent tests): the artboard moves the page with transforms, not by
    scrolling, so a sticky visual stays at the top of the steps. Following the
    artboard (the observer sees the transformed boxes), it switched while out of
    view, and the steps' look changed with the artboard's position.
  - **No re-render of the content on a step change:** the root's `--index` is
    set directly, a plain object keeps the value for a render from the parent.
- **`<Pointer>`:** `--x` and `--y` from 0 to 1 inside the root, 0.5 at first,
  where the pointer left. A mouse or a pen only, not while editing, not under
  reduced motion (movement from an interaction, WCAG 2.3.3).
- **`<Range>`:** a native slider after the content (`data-part="input"`),
  `label` required, `min`, `max` and `step` (0 to 100 in ones by default), the
  start in the middle or at `value`, snapped as the browser does. `--value` from
  0 to 1 on the root. The input's value is bound as its attribute: hydration
  sets an input's value property, which would undo a drag made before it. While
  editing it shows its start.
- **Values that survive a render:** Vue's `patchStyle` writes every key of a
  style on each patch, and a mechanic patches whenever its parent renders its
  slot. Pointer and Range set their properties directly and keep them in a plain
  object that the template's style reads.
- **The compiler:**
  - in a trigger, a component whose root isn't phrasing is refused (only those
    with a trigger slot were): a Range would put an `<input>` in a `<button>`;
    `<Icon>` and `<CountTo>` stay allowed;
  - the event and button messages name the mechanics with triggers
    (`triggeringComponents`), the state messages Steps too;
  - `<input>` and `v-model` point to `<Range>`.
- **Tests:** E2E, while editing, the three keep their first state, the steps too
  when the artboard brings the last one to the middle; in the preview, the steps
  follow the scroll and a jump past the end, the pointer's place stays when it
  leaves, and the slider moves one step per arrow key.
- **Sizes:** in `README.md` ("Ours, measured").

### 5e. The site's controls, Icon, the composition adapter, Compare

Done on 2026-11-28. Every composition styled the mechanics' controls from
scratch, so two carousels on one page had different arrows, and the agent got a
before/after handle almost right twice (not centred, then clipped). Decided with
the user that day (`README.md`, "The site's controls"):

- **The site's controls:** Slides' previous, next and plain dots, the Dialog's
  close button and backdrop, Compare's handle. They carry `data-bkc-control`;
  `unstyled` on the mechanic leaves them to the agent (its icon slots,
  `#prev`/`#next`/`#close`, show only then: `requires` on a slot, dropped by
  `checkTree` otherwise, a warning in the compiler). Tab triggers, Choice's
  options, the overlays' triggers and boxes stay the agent's.
- **Their look:** blökkli's neutral one (`shared/controls.ts`, `:where()`, the
  chevrons and the cross drawn on `:empty`), or the project's per mechanic, in a
  second head style (`bkc-controls`). Functional rules (places, clips) stay in
  the module's and set other properties, so the order doesn't matter.
- **The composition adapter** (`blokkli/composition/adapter.ts`,
  `defineCompositionAdapter` from `#blokkli/composition/runtime-adapter`): the
  icons' rendering, the controls' icons, the mechanics' texts in other
  languages, the controls' CSS per mechanic. Its own template
  (`composition-adapter`, app only), since the edit adapter only loads while
  editing; made once per app in `nuxtApp.runWithContext` and a detached effect
  scope (`useCompositionAdapter`).
- **A core `<Icon>`:** the names from the project's `icons.ts`
  (`defineCompositionIcons`, server-safe: the compiler checks them), filled in
  by the definitions' template; without `icons.ts` there's no `<Icon>`. The
  sandbox's `components/Icon/` is gone.
- **`<Compare>`:** `#before`, `#after`, captions between the tags (on the
  pictures at the top start by default, in their grid cell, positioned: the
  clipped picture is a stacking context), a built-in handle. The pointer is
  handled on the root (iOS doesn't move a range to a tapped point); the native
  input, hidden, is there for the keyboard and screen readers. One physical
  place, `--bkc-x`, mirrored under `:dir(rtl)`. While editing it renders as on
  the page, at its start, and nothing moves. The covered picture can't be
  selected by pointing (the editor picks by a block's box, which a clip doesn't
  change): left for later, with the slides and panels (README, "Showing the
  slide or panel of a block selected elsewhere"). Not chosen: the pictures side
  by side while editing (the agent's `aspect-ratio` on the root left an empty
  half below them, and the layout wasn't the page's).
- **The rule:** what the renderer can safely leave out is a warning, what can't
  be stored is an error. An enum value not in the list (an icon the site no
  longer has, where no content would go), a width at a missing breakpoint, a
  reserved id and a prop the definition doesn't have are now warnings; an
  unknown component, paragraph type or slot, and a required enum on a component
  with slots, stay errors. Tokens in `style` attributes are checked too, every
  unknown `var()` is named, and a failed compile gives its warnings.
- **Tests:** E2E, the site's controls with their icons and the sandbox's look
  after the module's rules, an `unstyled` carousel with its slot, Compare at
  both edges (the knob inside, the line at the value), by keyboard with the
  focus ring, right to left, and while editing at its start, as on the page.

### 5f. Countdown

Done on 2026-11-29. The last mechanic; Marquee was dropped that day ("a bit too
cheesy"). Decided with the user: the time zone is the composition adapter's,
units down to `smallest` with the language's names, `#ended` (`README.md`,
"`<Countdown>`"). A Plan agent reviewed the plan; its findings are in.

- **`datetime` props** (`types.ts`, `shared/datetime.ts`, shared by the
  compiler, the renderer's check and the mechanic): a date, or a date and time
  with an optional offset, HTML's syntax; a moment that doesn't exist is an
  error ("there's no 2027-02-29"). Stored as written. `toInstant()` reads a
  local time in a zone through `Intl` (`longOffset`), Temporal's "compatible"
  way: a time skipped in spring moves forward, a repeated one is the first. With
  `future`, a moment that has passed everywhere is a warning naming today.
- **The adapter's `timeZone`** (the sandbox: Europe/Zurich), read in the browser
  only: the server renders the units at zero, hidden, so nothing it renders
  depends on the clock or the zone.
- **`<Countdown to smallest labels>`:** a `<span role="timer">` with a span per
  unit, the number and the unit's name from `Intl.NumberFormat`'s parts
  (`labels="none"`: two digits, `aria-hidden`, the words visually hidden for
  screen readers). Rounded up to the smallest unit; leading zero units marked,
  never the last; `--days` etc.; `data-state` `running` or `ended`, and `#ended`
  instead of the units. A tick when the shown number next changes, and on
  `visibilitychange`. The module's rules: `tabular-nums`, a unit kept on one
  line, the hidden words.
- **A slot's `paragraphs: false`:** a placed paragraph in `#ended` is an error,
  as it can't be edited before the moment.
- **The enum warning's wording** is general now ("isn't one of its values (any
  more)"): Countdown's are the first fixed enums on the lenient path.
- **Tests:** unit (parsing, zones and their changes, the compiler's messages,
  the renderer's check), and E2E in an editor whose browser is in New York: a
  countdown written in Zurich's local time three days ahead reads three days, a
  clock with two digits and its spoken units, an ended one with its slot.

### Left for later

- A placed paragraph in an inactive panel or slide, in a closed dialog or
  popover, or Compare's covered picture, has no rectangle in the editor:
  selecting it elsewhere (the structure panel) could show its panel, slide or
  overlay, or move the handle. The visuals of a `<Steps>`'s later steps aren't
  shown while editing at all: the mechanic doesn't know which element belongs to
  which step (the agent's `--i`). The jubilee page (6b) has every case: the
  chronicle's later pictures, the second and third "Mitmachen" slides, the
  "Helfen" dialog's link, the programme's other days on a phone, the shore
  around 1900.
- Not planned (the user, 2026-12-06): a gallery whose thumbnails open one
  lightbox at their image (`<Slides>` in a `<Dialog>`, opened at an index). A
  project builds it as a paragraph; blökkli may provide one later.

## 6. Sandbox

### 6a. The CLI

Done on 2026-11-29. Decided with the user that day: seeded compositions are
compiled and signed outside the editor by a CLI that posts them to a running
app's compile route. Not in Node alone: a project's `icons.ts` may import
virtual Nitro modules (the sandbox's reads the sprite's names), and no project
should copy its icon names. Not "trusted" unsigned values: the renderer can't
tell a seeded value from one written through the editor. One generic CLI with a
namespace per module; not nuxi's `nuxt-<name>` hook, which spawns the binary
without a loaded Nuxt either. A Plan agent reviewed the plan.

- **`src/cli/`:** `blokkli`, with citty 0.2 (what nuxi uses; 0.1 takes a flag's
  value for the subcommand); the modules' namespaces load lazily. In this
  repository `bun run blokkli <module> <command>`. `--cwd` is the project's
  directory, for its `.env` (`process.loadEnvFile`, or a small reader on Bun
  before 1.4, the container's).
- **`blokkli composition compile [--url] [--out] [--strict] <files…>`:** a token
  from `NUXT_BLOKKLI_AUTH_SECRET` (`createAuthToken()`, beside
  `validateAuthToken()`), one request per file to `COMPOSITION_COMPILE_ROUTE`,
  `{ "<name>": { value, children, warnings } }` out. The compiler's messages as
  `path:line:column`; the app's failures (401, 404, 503, a 400 from
  nuxt-security's XSS validator, 413, a redirect, no answer) explained, and the
  rest of the files left. `--strict` fails on warnings; nothing is written on a
  failure. The private key stays in the app.
- **`blokkli composition keys`:** the key pair (`createKeyPair()` in `sign.ts`),
  replacing `scripts/composition-keys.ts`; `bun run composition:keys` runs it.
- **Typecheck:** the CLI imports runtime code, which the root's composite build
  config excludes, so the sandbox's server typecheck covers it.
- **Published later,** with the composition module: a `bin/blokkli.mjs` (a
  shebang file importing `dist/cli/index.mjs`), `files: ['bin']`, the build
  entry `./src/cli/index.ts`, `docs/cli.md` (`npx -p @blokkli/editor blokkli`),
  and `engines` raised to what `@nuxt/kit` needs.

### 6b. Keys, the seeded page

Done on 2026-11-30. Decided with the user that day, then planned (a Plan agent
reviewed the plan):

- **Sources** are `.composition` files in `content/compositions/`. A composition
  paragraph names one (`composition: <name>`, a reserved key of the seed) and
  lists the paragraphs it places, each with its key in `bkCompositionKey` and
  its fields in the YAML: the source only places them, a field there is an
  error.
- **The bakes compile first** (`.ddev/compile-compositions.sh`):
  `bun run blokkli composition compile --strict` through the frontend's compile
  route, into a temp file for `blokkli-playground:seed --compositions`. Before
  the database goes, so a failing source (warnings included) changes nothing.
  The seed checks each source's placed paragraphs against the YAML's (missing,
  extra, the wrong type, a duplicate key, fields in the source), and refuses a
  compiled source that no paragraph uses. Signed values are never committed:
  each environment signs with its own key.
- **The hosted deploy** starts its new frontend build on 127.0.0.1:3002 for the
  bakes (`--compile-url`): the running one is the previous release, whose
  compiler may not know what the content uses. It refuses to run without the
  auth secret and the key pair.
- **CI** makes a key pair per run, in `.ddev/.env.web`; the composition E2E
  (phase 4) no longer skips itself on GitHub.
- **The page** "800 Jahre Blockingen" (`nodes/jubilee.yml`, `/de/800-jahre`), 27
  to 29 August 2027 (the history's first mention is now 1227). Seven
  compositions written by hand, with every mechanic but Range: the hero with a
  countdown, the figures (CountTo), then and now (Compare), the programme (Tabs,
  columns on wide screens), the chronicle (Steps), joining in (Slides, Dialog,
  Pointer), and the practical part (Choice for the way there, a Popover,
  `<details>`). Choice isn't a filter of the programme, as first said: a choice
  that repeats content in several panels isn't one (its guide). Its header is
  "None". German only, since a composition's texts are the same in every
  language: the node and its menu link have `source: de` and German values. Once
  27 August 2027 has passed, the countdown's `future` check fails the strict
  bake: move the date then.
- **The menu in other languages:** Drupal shows a link in every language, with
  its original title. The frontend leaves out a main menu link without a
  translation in the page's language (`translatedMenu()`, `useInitData()`), from
  the link entity's translations; `blokkli_playground` lets everyone view the
  main menu's link entities, which only "administer menu" could.
- **E2E:** a fixture (`test/e2e-drupal/content/compositions/seeded`, the page
  "Seeded composition") and `features/composition/seeded.test.ts`: it renders on
  the server, signed, with its placed paragraphs, its image and link are blocks,
  and a changed source keeps them. The template's fingerprint covers the
  compiler, the sandbox's composition config and the public keys.
- **Found on the way:** the Steps and Compare guides' examples had keys that
  start with a digit, which the compiler refuses.
- **Hydration mismatches of `useId()`** on every page rendered on the server
  with one in its content (the front page's search field, the mechanics): the
  server's ids started `v-0-1`, the client's `v-0-3`. Not the compositions':
  nuxt-page-dependencies' `<NuxtPageDependency>` waited for the page in an async
  setup on the server only, so it was an async boundary there and not in the
  browser, and every id after it differed. It now waits in `onServerPrefetch`,
  which Vue registers on both sides: patched first, fixed in
  nuxt-page-dependencies 1.2.1 (2026-12-07), and the patch is gone.

### Next (2026-12-01)

Phases 1 to 6 are done. Open, outside "Left for later":

- **The hosted server's keys:** `ddev deploy` now refuses to run without
  `NUXT_BLOKKLI_AUTH_SECRET` and the composition key pair, which the hosted
  `.ddev/.env.web` doesn't have yet. Set them there before the next deploy
  (`plans/drupal-setup/12a-server-setup.md`, step 3); the private key never
  leaves the server.
- **CI:** the key pair that ci.yml makes per run, the bakes that sign with it,
  and the composition E2E ran on GitHub. Green since 2026-12-06: the controls'
  test looked for the CSS as written, and a build minifies it.
- **The `useId()` guard (done 2026-12-07):** a `<Tabs>` in the seeded E2E
  fixture (`test/e2e-drupal/content/compositions/seeded.composition`), and
  Nuxt's `debug: { hydration: true }` in the E2E build, without which a
  production build doesn't compare attributes at hydration. With
  nuxt-page-dependencies 1.2.0's component, the seeded spec fails on the dev
  server and against the E2E build; it passed against a build without the flag,
  and with the old fixture.
- **The next feature:** the selection of hidden placed paragraphs (above):
  phase 8.

## 7. The stored value

Done on 2026-12-05. Measured on the jubilee page (2026-12-04): its seven
compositions sent 124,379 bytes of GraphQL with every page view (18,764
gzipped), a third of it the sources, which only the editor reads. The user:
"absolutely a blocker"; nothing is released, so the format changed outright
(still version 1), and the source is stored separately ("the proper solution").
A Plan agent reviewed the plan. Now 40,596 bytes (10,757 gzipped).

- **The short signed form** (`shared/compact.ts`): the tree as arrays, the CSS
  as `[selector, 'prop:value;…']`, encoded by the compile route and decoded by
  `readCompiled` into the same nodes as before, so the checks, the renderer and
  the tools didn't change. The signed text stays a string in the option (PHP
  turns `{}` into `[]`).
- **The renderer writes the selectors' prefix** (`writeCss`): every part of a
  selector is scoped by construction; the compiler and the renderer check a part
  with `isSelectorPart`, and the scope must match what `scopeOf` writes. A value
  or a selector can't hold `; { }`, a comment, or an unclosed quote or bracket
  (`isBalanced`, in `checkDeclaration`). Class names keep their scope.
- **The source beside the output** (Drupal, `paragraphs_blokkli_composition`): a
  behavior setting of its own, `paragraphs_blokkli_composition` → `source`,
  which every copy of a paragraph carries.
  - `update_composition` takes `source`; `add_composition` (new) creates a
    composition with its output, source and children in one step (a default
    template's options, none of its paragraphs); a trait holds what both share.
  - The edit state's `compositionSource(uuid)`, for who may edit the page (an
    error otherwise); the adapter's `getCompositionSource`, `addComposition`.
  - The editor's `behaviorSettings` return only the options
    (`MutatedStateOptions`); `update_behavior_setting` and its bulk version
    refuse the source's key.
- **Pairing:** the scope is `scopeOf` the stored source (`shared/scope.ts`), so
  the editor checks that a loaded source belongs to the output
  (`readStoredSource`); otherwise the agent writes the composition anew. The
  source view loads it too; "Compile again" refuses when the source would
  change, and the agent writes it anew instead.
- **The compiler refuses half a character** (a lone surrogate), which PHP's JSON
  parser refuses now that the source travels on its own.
- **Seed and CLI:** the CLI writes the option's string and the stored source;
  the seed stores both as they come.
- **Tests:** kernel tests of both mutations, a duplicate, the refused key, the
  source field and its access; the unit tests of the compact form, the prefix
  and the refused values; the seeded E2E spec reads the stored source.
- **Not caused by this, seen on the way:** `SchedulerFieldAccessTest` fails with
  six errors in the module (also without these changes), and every kernel test
  class reports a deprecation of Twig's `FilesystemLoader::addPath()`.
- **Next:** the render benchmark, on this format (below).

### Rendering, measured

On 2026-12-05, on the jubilee page (seven compositions, 21 placed paragraphs,
324 elements in `<main>`), against the front page (186 elements) and "Topics"
(96), none with compositions.

- **The renderer's own work** (`shared/render.bench.ts`, Node, the whole page):
  0.94 ms from the options' strings to the checked tree and the CSS text.
  Parsing and decoding 0.24 ms, verifying the seven signatures (WebCrypto,
  uncached) 0.37, `checkTree` 0.09, `checkCss` and `writeCss` 0.28. Even several
  times slower on a phone, a few milliseconds.
- **Server-side rendering** (a production build, through nginx and Drupal's
  GraphQL, median of 20): the jubilee page 140 ms, the front page 178,
  "Topics" 134. Compositions cost no more than other paragraphs here.
- **The HTML:** 188 KB, against 94 KB for the front page: the markup 47 KB, the
  compositions' CSS 27 KB (seven `<style>`s), Nuxt's payload 91 KB, of which 41
  KB are the compositions' stored values again, which hydration needs.
- **In the browser** (a production build, the CPU slowed four times, a phone's
  viewport, cold caches, medians of five; throttled milliseconds):

  |                             | FCP | LCP | Compositions shown | TBT | JS requests / KB | Main-thread tasks |
  | --------------------------- | --- | --- | ------------------ | --- | ---------------- | ----------------- |
  | Jubilee, server-rendered    | 389 | 389 | 299                | 36  | 81 / 210         | 631               |
  | Front page, server-rendered | 363 | 446 | –                  | 99  | 60 / 177         | 480               |
  | Jubilee, SPA                | 761 | 847 | 769                | 11  | 116 / 215        | 904               |
  | Front page, SPA             | 639 | 693 | –                  | 0   | 92 / 181         | 619               |

  With a mobile network as well (150 ms round trip, 1.6 Mbps): on the server-
  rendered page the compositions are there with the HTML (261 ms), LCP 1.8 s
  (the front page 4.7 s, its header image); in the SPA they show with the first
  paint (3.1 s). The jubilee page's last script arrives about 0.5 s after the
  front page's.

- **So rendering is no bottleneck.** The verification doesn't hold the
  compositions back, and the extra main-thread time (+40 ms server-rendered, +70
  ms in the SPA, unthrottled) is in line with a page of nearly twice the front
  page's DOM; style recalculation doubles with the compositions' CSS.
- **What could still go, if it ever matters:**
  - the stored values in the payload of a server-rendered page (41 KB): only a
    composition without a mechanic could skip hydration and so its data;
  - about 24 more script requests (+33 KB): each mechanic is its own async
    chunk; one chunk for all of them would load in one round trip.
- Not measured: the editor's re-render after a write (the production build has
  no Test Cases sidebar to call the tools).

## 8. Hidden placed paragraphs

Two problems ("Left for later"), decided with the user on 2026-12-01:

- **Selected elsewhere** (the structure, search, the history, comments), a
  placed paragraph stays hidden: an inactive tab, choice or slide, a closed
  dialog or popover, a later step's visual, Compare's covered side. The editor
  measured its 0×0 box.
- **Pointing:** stacked blocks share one box (the chronicle's six pictures,
  Compare's two). The canvas takes the deepest block, and of two in one field
  always the same one (`AnimationCanvas`), whichever is visible.

Decided: the mechanics show a block selected elsewhere, following the selection
as the pager provider does for fields in proxy mode ("B"). Not chosen: a core
directive `v-blokkli-reveal` (a public API for what the selection already
tells), a DOM event like `beforematch` (no DOM-event contract in blökkli), the
composition's field in `proxy-mode="slot"` (only the shown block would be a
block: the rest of every composition would lose selection and inline editing in
place, and its band has icons in field order). First as a POC, for the user's UX
review of "800 Jahre Blockingen"; pointing is decided after it.

### 8a. The POC

Done on 2026-12-01:

- **`CompositionRenderer`**, while editing, watches the selection: when one
  block inside the composition becomes the only selected one (not while
  dragging), its element goes to the handlers that the mechanics register with
  `onReveal()` (`mechanics/reveal.ts`, provided by the renderer, nothing on the
  page). Before the render.
- **The mechanics:** Tabs and Choice (`useOneAtATime`) and Slides show the item
  whose panel or slide holds it; Dialog and Popover open; Steps goes to the step
  that holds it, or to the one its inherited `--i` names (`visualStep()`), so it
  no longer stays on its first step while editing; Compare moves the handle to
  the edge that shows the whole picture (100 for the before, 0 for the after).
  Their state stays when the selection moves on, as in proxy fields; only a new
  selection shows a block.
- **The core:** `whenRendered` (the artboard's `scrollIntoView` and
  `scrollSelectionIntoView`) runs its callback after the next render, also for a
  block that has an element, so the scroll measures the block shown.
- **Tests:** unit (`holderIndex`, `visualStep`), E2E in the composition tools
  spec (each case selected as the structure panel does, the box measured).
- **Overlays while editing:** phase 8b.
- **Not in it:** pointing (stacked blocks, a pager for Steps while editing), the
  project's own mechanics (phase 8j), Range's `--value` visuals.

### 8b. Overlays while editing

Done on 2026-12-01, from the user's review of 8a. The "Helfen" dialog, opened
inline in its card (5c's way, by a selection or its trigger), made the card's
single row as tall as its content; the image followed the row, kept 3:2 and
widened its column from 414 to 998 px, and the track cut off the text column.
Any layout that depends on its height or width broke the same way: the agent's
CSS was written for a dialog out of the flow.

- **Out of the flow, framed by the composition** (the user chose it over inline
  with a rule for the agent, and over a box after the composition): while
  editing, an open dialog is `position: fixed` inside the wrapper, whose layout
  containment makes it the frame and whose paint containment clips it, centred
  over the composition, above its positioned content, with a backdrop of the
  composition's size (`mechanics/overlay.ts`). No track on the way cuts it off.
  Not the top layer, which would cover the editor. A popover is fixed at its
  trigger with anchor positioning, as on the page (flipped where the composition
  has no room below).
- **The composition grows to hold an open dialog** (the user chose it over
  letting it overflow the composition): centred over a composition smaller than
  itself (a trigger and a sentence holding a lightbox), the dialog was clipped
  to the composition's strip. The Dialog reports its height (`useHeldInFrame()`,
  a `ResizeObserver`; closed, no height releases it), and the renderer sets the
  wrapper's `min-height` to the tallest open one and 32 px. The composition's
  own layout stays; the space below it grows. A popover doesn't hold the frame.
- **Tests:** E2E, the dialog fixed and inside the composition, the content in
  its place, the height back after closing; the popover fixed beside its
  trigger, inside the composition.
- **An overlay follows the selection** (the user chose it over staying open
  until its trigger or close button closes it, and over closing only what the
  selection opened): it's open while a block in it is selected. Selecting
  anything outside it (the composition itself, a block elsewhere, nothing)
  closes it; its trigger still opens it, until the selection changes. Found with
  Tab into the dialog, then Shift+Tab back to the composition: the dialog stayed
  open, dimming it. The renderer gives the mechanics every selection change
  (`onSelection()`, the selected blocks inside the composition); `onReveal()` is
  the case of one. Tabs, slides, steps and Compare keep their state, as the
  pager does. E2E: selecting the composition closes the dialog (red with the old
  open-only handler).
- **The backdrop closes it** (the user chose it over leaving it and over opening
  it below its trigger): it's `v-blokkli-clickable`, as on the page. Escape
  (which clears the selection), the close button and a selection outside close
  it too. `clickableAt()` (the editor's selection feature) picked by rectangle
  as well: the backdrop would have taken a click on the dialog's text, and the
  composition's buttons the clicks on the backdrop over them. Inside a
  composition it now asks `dom.getShownElementAt()`, and the cursor's answer is
  cached per frame. E2E: a click on the dialog's text keeps it open, one on the
  backdrop closes it (red when clickables pick by rectangle).
- **Inside the dialog, a click keeps the selection** (the user found that with
  the link in "Helfen" selected, a click on the dialog's text selected the
  composition and closed it; the user chose this over the composition never
  closing it and over guessing from the pointer): a core contract,
  `KEEPS_SELECTION_ATTRIBUTE` (`data-blokkli-keeps-selection`), which Dialog and
  Popover set while open. `dom.getShownBlockAt()` answers null for a hit on such
  an element's own markup (not a block inside it, not a clickable such as its
  close button); the canvas then does nothing, the hover shows nothing. It now
  also hit-tests a block's own composition field when the point is in it, so the
  dialog's text over no placed block counts too. E2E: with the image in the
  dialog selected, a click on its text keeps both (red without the rule).
- **Seen while testing:** the artboard (artboard-deluxe) takes a new page height
  300 ms after a resize; until then it can't scroll past the old one. A dialog
  that makes a composition at the page's end grow can be out of reach for that
  moment. The E2E helper `pointAt()` scrolls again while its target is off
  screen. Gone with artboard-deluxe 0.2.0 (8h).
- **For the review:** in a small composition the dialog covers its trigger. A
  click on the open dialog's text (not on a block) selects the block under it:
  the canvas picks by box and doesn't know the dialog covers it (in "Mitmachen",
  the "Helfen" image), so the dialog closes. Part of pointing (8a, "Not in it"):
  fixed in 8d, and the dialog keeps the selection (above).

### 8c. Editing styles

Done on 2026-12-01, from the user's review of the chronicle: its visual stayed
at the top of the steps (the artboard moves the page with a transform, so
`sticky` never sticks), the moments 40vh apart below it, and the six pictures
stacked in one box.

The principles, from the user: the agent changes a composition's structure, the
editors make light edits (an image, a text, a link), so they must reach every
placed paragraph; and the editor must look like the page, where they saw what
they want to change. A view of the module's own breaks that, and so does a
second design per composition (every visitor loads it, and each composition
would feel different).

- **Decided:** `@editing { … }` in the composition's CSS: its rules apply only
  while editing, as if written outside the block (`writeCss`), and are left out
  on the page. Light: only where a layout depends on scrolling or stacking, so
  each paragraph gets its own box. The compiler refuses a condition
  (`@editing (…)`), the check drops one; a `display` on a panel's class inside
  it doesn't warn. The agent's guide (CSS) and the Steps guide say when and how.
- **The chronicle** (seeded): six rules make each picture a row beside its
  moment: `display: contents` on the visual, the pictures' box and the list puts
  the pictures and the `<li>`s into one grid, `grid-auto-flow: dense` pairs them
  by order. Tried in the browser first: each picture beside its year, a click on
  each selects it. Two columns at every width (one column would list the
  pictures first).
- **Not chosen:** sticky emulated from the artboard's offset (every frame, and
  the editor's cached boxes, `dom.updateVisibleRects()`, don't follow a
  transform); the visual moved to the active moment; one moment at a time with
  an editor-only pager (rules about the agent's markup); rows from a new Steps
  API (a breaking change).
- **Tests:** unit (the compiler's scoping and refusal, the check, `writeCss` in
  both modes); E2E, the Steps case: its `@editing` rules apply while editing,
  not in the preview.
- **Still open:** pointing at stacked blocks where no `@editing` rules unstack
  them (Compare's covered side, an agent that wrote none): 8d.

### 8d. Pointing at what is seen

Done on 2026-12-01. The canvas picked by the cached rectangles: the deepest
block, and of two in one field the first (`AnimationCanvas`); the hover outline
the same, every frame. Stacked blocks share one rectangle, so Compare's visible
side, a stacked picture or a block under an open dialog were picked by order.
The page takes no pointer events while editing (`.bk-main-canvas`).

- **Decided** (the user chose it over a second click going deeper, a menu on
  ties, and leaving it): the browser's hit testing. `dom.getShownBlockAt()`:
  where the block's field is placed by its host (`hostPlacesBlocks`), the field
  takes pointer events for one `document.elementsFromPoint()`; the first hit in
  the field that isn't fully transparent (opacity multiplied up to the field)
  gives the block, or the host's block when its own markup is on top. Hit
  testing respects `clip-path`. Elsewhere nothing changes. The click and the
  hover use it; the hover keeps the last answer until the pointer, the artboard
  or the selection changes, and leaves out the blocks under the one shown.
- **A consequence:** a click on an open dialog's text selected the composition;
  with a block in the dialog selected, that closed the dialog. Now the dialog
  keeps the selection (8b).
- **Drop targets too** (the user found it dragging from the media library: both
  pictures' media fields have one rectangle, and the first took the drop): the
  drag overlay asks `dom.getShownElementAt()` which of the drop areas under the
  pointer the browser shows, or none (the host's dialog on top). The highlight
  still covers the shared rectangle; the picture's title in its label would tell
  them apart, if the pointer isn't enough. Not chosen: widths instead of
  `clip-path` (an inner drop area keeps its full rectangle, the page would
  change, and stacked pictures elsewhere would still need the hit test).
- **Compare's reveal, changed** (the user found it on "Damals und heute"): a
  click picked the side in view, and the reveal then showed it whole, which
  covered the other side for good. Now the handle only moves for a side it
  covers fully (a Compare that starts at an edge), back to the split it starts
  with, or the middle; a side partly in view keeps the handle where it is.
- **Tests:** E2E, Compare's side shown whole by a selection elsewhere is the one
  a click picks (both ways; red without the hit test), and a click on an open
  dialog's text over an image keeps the selection, without picking the image.
  Checked on "Damals und heute".

### 8e. The analyzer's outline

Done on 2026-12-06, from the user's review: the alt-text outline around a
chronicle picture was 426 px tall, the picture 379 px. Not the compositions':
the highlights renderer measured an outlined element that isn't its block's own
(an image, a text) once, and kept the box until a resize, a reload or an option
change, so a layout shift while loading left the outline behind.

- **Relative to its block** (the user chose it over a ResizeObserver per
  outlined element and over measuring every frame): the box is kept relative to
  the rectangle of the block that holds it, which the dom provider's observers
  keep current, and measured again when that rectangle has a new `time`
  (`dom.getClosestBlockUuid()`, new). Outside any block: measured once, as
  before.
- **The tooltip follows too:** its position read the cache, which isn't
  reactive, so it stayed where it was while the pointer stayed on the same
  outline. It now depends on the key of the boxes last drawn.
- **Not covered:**
  - an element that moves inside a block whose size stays (a margin on the image
    paragraph's image: its wrapper keeps its size);
  - a block whose border box changes but not its content box (a padding): the
    dom provider's ResizeObserver watches the content box;
  - a shift while the pointer rests: covered since 8h (a block that resizes asks
    the canvas to draw). The reason given here first (the canvas drawing for 120
    frames after a move) was wrong: the artboard requested a draw on every
    frame, so the canvas never stopped.
- **Tests:** E2E in the alt-text spec: content above the image makes its block
  grow, and the outline and its tooltip follow (red without either fix: 160 px
  behind). Checked on "800 Jahre".

### 8f. No paint containment

Done on 2026-12-06. The user, on the popover cut off while editing: the carousel
buttons' focus outline and shadow were cut at the composition's edges on the
page too, and a negative margin can be art direction. The agent is trusted with
the whole composition already, and a person reviews it.

- **The wrapper keeps `contain: layout`** (`shared/styles.ts`): a fixed element
  stays inside the composition, its z-index values stay inside its stacking
  context, and the overlays while editing keep their frame. What sticks out of
  its box shows, over its neighbours.
- **The agent's guide** says so ("What sticks out shows … Mean it.") and no
  longer that `fixed` is clipped.
- **Not chosen:** `overflow: clip` with `overflow-clip-margin: 1rem` (whole
  rings in Chrome and Firefox; Safari doesn't have the property and clips at the
  edge), keeping the clipping and moving our controls' rings inside.
- **The popover while editing** now shows whole, past the composition. Without
  room above or below its trigger it still covered the trigger (8g).
- **Tests:** E2E in the composition tools spec: a negative top margin puts
  content above the composition, and the browser shows it there (red with paint
  containment). Checked on "Mitmachen" (the focus outline of "next") and
  "Praktisch".

### 8g. A popover without room

Done on 2026-12-06. While editing, the popover's frame is the composition (fixed
inside its layout containment): without room above or below its trigger there,
the browser moved it back inside, over its trigger. On "800 Jahre Blockingen" it
has room ("Festpass" in a 552 px composition); a short composition with a tall
popover doesn't.

- **`align-self: unsafe start`** in `editingPopoverStyle`: the browser doesn't
  move it, so it stays below its trigger and reaches past the composition,
  covering the blocks below until it closes. Flipping above where there's room
  stays (measured in Chromium: a 220 px popover in a 172 px composition sat at
  the trigger's bottom; a 100 px one flipped above, as before). On the page
  nothing changes: the window is its frame, and it stays in it.
- **Not chosen:** the composition growing to hold it, as for the dialog (the
  blocks below move while it's open, and one that fits above opens below);
  leaving it.
- **The engines** (checked 2026-12-09 on "800 Jahre", "Festpass", in
  Playwright's Chromium 159, Firefox 159 and WebKit 26.4): with room below, it
  opens below; without room, it stays below its trigger and reaches past the
  composition; with room above only, it flips above. In all three, its edge is
  the trigger's edge. One difference: an open popover that grows until it fits
  nowhere stays on the side where it last fit in Chromium and WebKit (above),
  and goes back below in Firefox. Both leave the trigger free.
- **Not covered, on purpose** (the user, 2026-12-09: "really an edge case"):
  what reaches past the end of the page is cut there while editing, and the
  editor doesn't scroll to it. The artboard's `contain: paint`
  (`features/artboard/Renderer.vue`) clips at the page's end. It takes a
  composition shorter than its popover, last on the page, with less room after
  it than the popover reaches past it: on "800 Jahre", "Praktisch" is last, and
  the footer leaves 406 px (the popover draws over it). On the page, the popover
  is in the top layer, and nothing is cut. The fix, if a page needs it: while an
  open popover reaches past the end, the editor adds that much space after the
  page (the popover reports its box as the dialog does, a small API of the ui
  provider adds the space), as a browser makes a page scroll as far as what's
  positioned past its end. Not chosen: dropping `paint` from the artboard's
  containment (the whole editor; what's wider than the page would draw over the
  editor's grey area).
- **Tests:** E2E in the composition tools spec: a line of text with a 16rem
  popover; the popover's top is the trigger's bottom and it reaches past the
  composition (red without the declaration: 28.5 px above).

### 8h. The artboard: render on demand

Done on 2026-12-06. The artboard (artboard-deluxe, the user's library) took a
new page height 300 ms late, and blökkli requested a draw on every frame: the
editor drew 175 frames in 3 s with nothing happening. The user released
artboard-deluxe 0.2.0 from blökkli's feedback: no debounce on its
ResizeObserver, render on demand (`loop()` returns `changed`,
`onRequestFrame()`), no non-finite offset, scale or size, momentum independent
of the frame rate.

- **The renderer** (`features/artboard/Renderer.vue`) requests a draw while the
  artboard changes and when it asks for one, not on every frame. The draw
  requests after each artboard call are gone, and so are blökkli's NaN guards
  (the library refuses non-finite values, also in `initTransform`), the second
  `watch(options)` and the per-frame copy of the artboard's size into
  `ui.artboardSize` (the ui provider's own ResizeObserver sets it).
- **What else asks the canvas to draw** (`providers/animation.ts`): the pointer
  (hover), a scroll inside the page (a carousel's track), and a block that
  changed its size (`block:resize`, emitted by the dom provider's
  ResizeObserver).
- **Measured on "800 Jahre":** 0 frames while idle; PageDown, a scroll to an
  offset, wheel scrolling animate to their end, then the canvas stops; a pointer
  move, a block that grows and a box scrolled inside the page draw.
- **Not covered:** what moves without a resize or a scroll, as a block's CSS
  transform animation: the canvas draws for two seconds after the last request,
  then outlines stay where they were until the next one.
- **Tests:** the alt-text spec's outline test waits until the canvas rests and
  pins the page's height, so only the block's resize can ask for a draw (red
  without `block:resize`: 160 px behind). The E2E helper `canvasAtRest()` is
  new. Full E2E: 138 files, 610 tests passed.

### 8i. The drag's source in the E2E helper

Done on 2026-12-06. "picks the block that is seen" failed now and then: the
helper `startDrag()` gave the drag `document.body` as the element it comes from,
the dragging overlay copied it (`cloneNode(true)`, no size check for media and
search items), and while the drag lasted every locator found its element twice,
the page's and the copy's. Whether the copy was mounted when the test read the
Compare block's box was timing.

- **The helper** (`test/e2e-drupal/support/dropAreas.ts`) gives the drag an
  invisible element of a card's size, as the library's or the search's (the user
  chose it over dragging the real card from the sidebar, and over reading the
  box before the drag in that one test).
- **Tests:** the composition test reads the box with the copy in the overlay
  (red with `document.body`: strict mode, two elements; green three times in a
  row). The helper's other callers (`drop-languages`,
  `droppable-field-edit/add`) pass. On "800 Jahre", the copy during such a drag
  is the stand-in alone.

### 8j. A project's own mechanics

Done on 2026-12-08. A component of the project's
(`<rootDir>/blokkli/composition/components/<Tag>/`) can show a block that its
hidden part holds while editing, as blökkli's do.

- **The alias** `#blokkli/composition/mechanics` (`runtime/mechanics/index.ts`):
  `onSelection()`, `onReveal()`, `holderIndex()` and `useOneAtATime()` (the user
  chose a barrel over an alias for `reveal.ts` alone). It leads to the same
  module as blökkli's components: a second copy of `reveal.ts` has its own
  injection key, and its handlers never run.
- **The sandbox's `<Flip>`**
  (`sandbox/frontend/blokkli/composition/components/Flip`): a card with two
  faces and a button that turns it; `onReveal()` turns it to the face that holds
  the selected block. Its `guide.md` goes into the agent's guide (the user chose
  it over a typecheck alone, so that the path is E2E tested).
- **Tests:** `features/composition/own-component` with the fixture
  `nodes/flip-composition.yml` (a link on the back): the button on the page, and
  the card turned to the back by a selection while editing. Red with the barrel
  pointing at a copy of `reveal.ts`. The editor's block rects have a minimum of
  24 px (`MIN_RECT_SIZE`), so the spec checks the link's own box. The
  composition tools spec's reveal test does the same since 8k.

### 8k. Blocks that another one moves

Done on 2026-12-08. The composition tools spec's reveal test checked the tab's
block by the editor's rect (`> 0`), which a hidden block passes too: rects have
a minimum of 24 px. It now checks the image's own box (red with the tab's reveal
turned off, where the old check passed).

With it, "writes slides and a choice" failed on every run of the whole file
(alone it passed, as it did before): the first click through the canvas selected
the hero of an earlier composition, not the new one. The editor had the hero 158
px higher than it was: the new composition, inserted at the start, reached its
height after the blocks below it were measured, and they moved at their own
size. The ResizeObserver only updated the size of the block that resized;
positions came from measuring on `state:reloaded` (at once and 300 ms later),
option changes, a click or a selection, and the IntersectionObserver.

- **The dom provider's ResizeObserver** (the user chose it over measuring before
  a click, and over waiting in the test) measures every block again
  (`updateVisibleRects()`: all below 150 blocks, the visible ones above) when a
  registered block resizes, measured or not (one that was just added and grows).
  Once per frame, after the layout.
- **Tests:** E2E in `features/selection/block-rects`: the front page's text
  grows by 120 px, and the stored rect of the fragment at the end follows within
  two frames (red five times in a row without it, the rect where it was). The
  test waits for the editor's own full measurements (500 ms after the first
  render, 300 ms after a state reload), which otherwise hid the bug now and
  then; the fragment is below the area the IntersectionObserver watches. The
  composition tools spec passes, the slides test with it.
- **Still not covered** (8d): an element that moves inside a block whose size
  stays (a margin), a padding-only change (8l), and a CSS transform animation
  (8h).

### 8l. A padding that grows

Done on 2026-12-08. The dom provider's ResizeObserver watched each block's
content box (the default), while it stored the border box (`borderBoxSize`): a
padding that grows left the content box as it was, so neither the block's rect
nor the blocks after it followed. Measured on the front page's text
(`box-sizing: border-box`, auto height), 120 px of padding-bottom: the editor
had 0 px of the text's growth and of the fragment's move, against 120 px.

- **The observer watches the border box** (`observe(el, { box: 'border-box' })`;
  the user chose it over a second observer for the content box). A change of the
  content box alone (a block of a fixed size whose padding changes) isn't
  reported: nothing outside the block moves, only an outline on an element
  inside it, which is the open case of an element that moves inside a block.
- **Tests:** E2E in `features/selection/block-rects`: the text grows by a child
  or by its padding, and its stored height and the fragment's place follow (the
  padding case red three times in a row without it, both at 0).
- **Not covered:** a margin on a block in the host's own field changes no
  block's box: the blocks after it stay where they were (measured: 0 px against
  120 px, with either box). Observing the fields' elements too would cover a
  margin between blocks, not one that collapses through the field's edge. Done
  in 8m.

### 8m. A margin that grows

Done on 2026-12-09. A block's margin changes no box that an observer watched:
120 px of margin on the front page's text (its field is a flex container, so
nothing collapses) left the editor's rects of the text (margin above) and of the
fragment at the end where they were, while both moved 120 px. In practice a
project's spacing option: while it changes, the editor only redraws
(`option:update`); the full measuring of `option:finish-change` never comes with
a mouse, only the touch timeout in `features/options/Form` emits it. The rects
stayed stale until the options were stored.

- **The dom provider's ResizeObserver also watches the artboard**
  (`.bk-main-canvas`, border box, from the provider's mount), whose height
  follows the page's, and measures every block again when it resizes (the user
  chose it over observing the fields, which misses a margin that collapses
  through a field's edge, and over measuring after `option:update`, which misses
  everything but options). Also covers blocks inside other blocks.
- **Not covered:** a move that leaves the page's size as it is: a side margin on
  a block of a fixed width, one margin growing as another shrinks, a block in a
  container of a fixed height.
- **Tests:** E2E in `features/selection/block-rects`: a margin above the text,
  and the stored places of the text and of the fragment follow (red without it,
  both at 0). The spec now compares the stored change with the elements' for the
  text's height and place and the fragment's place, and copies the rects it
  starts from: the editor updates them in place.
- **The end of an option change for a mouse** (2026-12-09): the actions toolbar
  ended it 500 ms after the mouse left, by setting the flags, without
  `option:finish-change`. `ui.stopChangingOptions()` now ends it for both (the
  toolbar for a mouse, the form's touch timer) and emits the event; the drag
  style cache resets on it (`providers/theme.ts`), instead of the form
  invalidating its blocks' styles and measuring them itself (the dom provider
  measures on the event). E2E: `features/options/finish-change` (red without it,
  no event).
- **Found:** the directive provider's rects (editable and droppable fields in
  blocks) follow neither block resizes nor the page's. Done in 8n.

### 8n. Fields that move with their blocks

Done on 2026-12-09. The directive provider keeps a rect of every editable and
droppable field near the screen: a click opens the field under the pointer
(`AnimationCanvas`), the hover renderer outlines it. Its IntersectionObserver
only reports a field that comes onto the screen or leaves it; otherwise only a
state reload, a window resize, `option:finish-change` and `ui:update-rects`
(which nothing emits) measured them. Measured on the front page: 120 px before
the text's content, or as a margin above it, moved its `field_text` by 120 px,
and its rect stayed (0 px).

- **The directive provider measures again on `block:resize`**, which the dom
  provider emits after it measured the blocks again (a block or the page
  resized): `updateRects()`, all fields below 150, the visible ones above (the
  user chose it over a ResizeObserver per field, and over measuring where the
  rects are read, which the hover renderer would do every frame).
- **Not covered:** the same as blocks: a field that moves while its block and
  the page keep their size. Partly done in 8o.
- **Tests:** E2E in `features/selection/block-rects`: the text's child now goes
  before its content, and the text field's stored place follows, for the child
  and for the margin (both red without it, at 0).

### 8o. Moves without a resize

Done on 2026-12-09. No observer sees a block that moves while no size changes.
Measured on the front page: a transition of the text's `transform` by 120 px,
and the call to action in the field made a box of 600 px and scrolled by 100 px;
both stayed where they had been (0 px against 120 and -100). Both happen on real
sites: a carousel's scroll-snap track, or one that moves its track with a
transform (Swiper, Embla). Slides pages while editing; its comment named the
stale rectangles as a reason, now dropped.

- **The dom provider listens on the artboard** (capture, passive) for `scroll`,
  `transitionend` and `animationend`, and measures the blocks again at the next
  frame, once however many came, as after a resize (and with it, through
  `block:resize`, the directive provider's fields). Every transition counts: a
  list of the properties that move things would miss some (a width, a padding,
  `flex-basis`). The user asked whether it was a proper fix: it completes the
  provider's measuring on the causes, with no timer; a pick by the browser's hit
  test (`elementsFromPoint()` first, the rectangles for empty blocks) would
  remove the dependence on the causes, a larger change, only if moves by script
  turn up.
- **Not covered:** a move by script without a transition
  (`requestAnimationFrame`, GSAP), and the places during a transition (right
  once it has ended).
- **Tests:** E2E in `features/selection/block-rects`: the text moved by a
  transition (the text and its field follow) and the field scrolled (the call to
  action and the fragment follow); both red without it, at 0.

### 8p. Range's value

Done on 2026-12-09 (8a, "Not in it"). While editing, a `<Range>` stays at its
start, and content shown only at another value (the guide's picture of each era,
faded in by its distance to the value) was out of sight when selected elsewhere,
and out of reach for the pointer. No composition in the sandbox or the fixtures
had one (the E2E specs write theirs).

- **Decided** (the user chose it over the other three): as Steps' `--i`. The
  guide gives each element its place as `--v`, from 0 to 1 like `--value`, and a
  block selected elsewhere moves the slider to its inherited `--v`
  (`visualValue()` in `mechanics/range.ts`, snapped to the scale). Content
  without one stays where it is.
- **Not chosen:** trying the values until the block shows (a guess at "visible",
  and a transition on opacity reads the old value right after the change); the
  slider working while editing, set by a click at its position (a click with
  coordinates for every clickable, no drag, and no help for a selection
  elsewhere; it may come later if pointing at each value matters); only the
  guide, the values side by side in `@editing`.
- **Still:** pointing reaches what the current value shows; the structure panel
  reaches the rest.
- **The example** (the user chose a seeded one over one made in the editor):
  "Wie Blockingen gewachsen ist" on "800 Jahre" (`jubilee-growth`, after the
  chronicle), a slider from 1930 to 2025 in steps of 5, four eras with a picture
  each (the old town lane, Seefeld school, the administrative centre, a
  residential street) and a note with the population (about 15 000 today, as the
  administration's page says), the years under the slider at their places. The
  page now has every mechanic. Checked after the bake: on the page a click on
  the slider goes to 1990 and End to 2025; in the editor, the 1990 picture
  selected elsewhere moves it to 1990 and shows that picture alone, the 1965 one
  to 1965.
- **Tests:** unit (`visualValue`); E2E in the composition tools spec, the case
  of the hidden placed paragraphs: a picture at 0.5714, faded out at the start,
  selected elsewhere moves the slider to 1950 and shows it (red without:
  `--value` stayed 0).

### Still open (2026-12-06)

Nothing from the user's review of "800 Jahre Blockingen".

## Not in this plan

From "Open" in `README.md`:

- seeing the result (images in tool results);
- translatable plain texts (a separate feature of blökkli, decided in
  `texts.md`);
- finished examples for the agent;
- an analyzer for an image's displayed width.
