---
description:
  Reference for blökkli's composition module (src/modules/composition/) and
  Drupal's paragraphs_blokkli_composition — bespoke sections the agent writes as
  a source, which Nuxt's server compiles and signs and the renderer verifies and
  checks again. Use when working on the compiler, the renderer, the mechanics or
  blökkli's composition components, the agent's composition tools, composition
  texts, the CLI, or the composition fixtures
---

# Composition Module

A composition is one paragraph (`blokkli_composition`) that holds a one-off
section no paragraph type fits: a campaign hero, a timeline, a calculator. The
agent writes its **source**, a Vue-like SFC; Nuxt's server compiles, checks and
signs it; the page renders the signed **output**. Editors edit only its texts
and the paragraphs it places; its structure and CSS change only through the
agent (or "Compile again" of the stored source).

Projects import it as `@blokkli/editor/composition` (`build.config.ts` builds it
into `dist/modules/composition/`); the sandbox imports it from `src/`. Its
Drupal side is on the submodule's branch `compositions`. The docs for projects
are `docs/modules/composition/` and `docs/cli.md`; the consumer skill is
`skills/blokkli-setup-compositions/`.

## Terms

| Term                 | What it is                                                                                                                                                                                                                                                                                                       |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| source               | What the agent writes: HTML elements, components (`<Tabs>`), placed paragraphs (`<ParagraphImage key />`, their fields beside it), `{{ texts.key }}`, a `<script setup>` of literals, a `<style>`.                                                                                                               |
| output               | The option's value, `StoredComposition` (`runtime/shared/format.ts`): `{ compiled, signature, kid, measured? }`. `compiled` is the JSON of an `EncodedComposition` (version, scope, tree, CSS).                                                                                                                  |
| signature, kid       | ECDSA P-256 over `compiled`; `kid` names the key (first 8 bytes of the SHA-256 of its SPKI). The signature proves where an output comes from, not that it's safe: the compiler signs what it compiled.                                                                                                           |
| scope                | `scopeOf(source)` (`runtime/shared/scope.ts`). The wrapper gets `data-bkc="<scope>"`; every selector is prefixed with it, and class, keyframe, counter, anchor and timeline names renamed.                                                                                                                       |
| placed paragraph     | A real paragraph of the project's types in `field_blokkli_composition_parts`, placed by its key (the option `bkCompositionKey`). Despite the field's name: no structure is there.                                                                                                                                |
| promoted type        | A paragraph type with a component for compositions (`renderFor: [{ parentBundle: 'blokkli_composition' }]`); its tag is `Paragraph` + the PascalCase bundle.                                                                                                                                                     |
| component            | A tag the compiler knows: blökkli's mechanics (`Tabs`, `Slides`, `Choice`, `Dialog`, …), `<Icon>`, and the project's own.                                                                                                                                                                                        |
| mechanic             | A headless component: state, roles and keys; the look is the agent's CSS on `data-part`/`data-state` and custom properties, plus the site's controls (`data-bkc-control`).                                                                                                                                       |
| tokens, site classes | `blokkli/composition/tokens.ts` (`defineCompositionTokens`): breakpoints, token groups (CSS variables), the `frame` around a composition (one, or one per value of an option that picks the container: image sizes, the agent's widths), and the site's classes, which keep their names.                         |
| text key             | `texts.<key>` in the source; its words are in `field_blokkli_composition_texts`, by key and language. Role `plain` or `markup` (`v-html`). Literal text in the source is structure.                                                                                                                              |
| measured             | The boxes of the placed images, measured by the editor at each write (`runtime/editor/measure/`): straight-line ranges against the composition's width (a dialog's: the window's), a ratio, a top. Not signed: `for` holds the start of the signature, and `readMeasured` drops a measurement of another output. |
| guide                | What `get_composition_guide` returns: generated from the definitions, tokens, children, `site.md` and each component's `guide.md`.                                                                                                                                                                               |

## Where things are

Paths that don't start with `src/`, `sandbox/`, `test/` or `.ddev/` are below
`src/modules/composition/`.

| Path                                                                  | What                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                                                            | Aliases (`#blokkli/composition/*`), the collector, the complex option type `composition`, runtime config (keys), the compile route.                                                                                                                                                                                                                                  |
| `build/CompositionCollector.ts`, `build/templates/`                   | Reads blökkli's and the project's `blokkli/composition/`; writes `composition-definitions`, `-components`, `-guide`, `-adapter`, `-children`, `-config`.                                                                                                                                                                                                             |
| `runtime/shared/`                                                     | Shared by compiler and renderer: `markup.ts` (allowed elements, attributes, at-rules, forbidden functions and selectors, reserved ids), `css.ts`, `check.ts` (the renderer's second check), `format.ts`, `compact.ts`, `convert.ts`, `verify.ts`, `scope.ts`, `texts.ts`, `frame.ts` (a frame's width per window width), `placement.ts`, `styles.ts`, `controls.ts`. |
| `runtime/server/compiler/`, `runtime/server/api/compile.ts`           | The compiler (`parse`, `tree`, `css`, `constants`, `warnings`, `sign`) and the route `POST /api/blokkli/composition/compile`.                                                                                                                                                                                                                                        |
| `runtime/components/`                                                 | `CompositionRenderer`, `CompositionNodes` (the tree as VNodes), `ItemSlot`, `TextSpan`, `CompositionNotice` (why nothing renders, while editing).                                                                                                                                                                                                                    |
| `runtime/blokkli/composition/components/`                             | blökkli's components: `<Tag>/{definition.ts, render.vue, guide.md}`.                                                                                                                                                                                                                                                                                                 |
| `runtime/mechanics/`                                                  | What components use while editing (`#blokkli/composition/mechanics`), and the engines (`oneAtATime`, `steps`, `range`, texts).                                                                                                                                                                                                                                       |
| `runtime/agent/`, `runtime/blokkli/tools/`, `runtime/blokkli/skills/` | The agent's helpers, its six tools, and its skill `composition`.                                                                                                                                                                                                                                                                                                     |
| `runtime/editor/`                                                     | `CompositionEditor` (the texts; beside them the state and the source), `CompositionMeasure` (the box the editor measures in, on the page in core's measuring mode `?blokkliMeasure=`), `texts.ts` (the texts resolver), `features/composition` (start checks).                                                                                                       |
| `runtime/helpers/compile.ts`                                          | The editor's call of the compile route (the tools and "Compile again").                                                                                                                                                                                                                                                                                              |
| `runtime/runtimeAdapter.ts`, `runtime/types.ts`                       | `defineCompositionAdapter`, and the project's API: `defineCompositionComponent`, `defineCompositionTokens`, `defineCompositionIcons`.                                                                                                                                                                                                                                |
| `cli/`                                                                | The CLI's `composition keys` and `composition compile` (entry `src/cli/index.ts`).                                                                                                                                                                                                                                                                                   |

## The security model

Every change keeps these:

- **Checked twice.** The compiler checks a source when it's written; the
  renderer verifies the signature and checks the tree again
  (`runtime/shared/check.ts`), dropping what doesn't pass. A hole in the
  compiler or a leaked key must not put a script or an event handler on a page.
  Both read the same rules (`runtime/shared/markup.ts`, `css.ts`): change a rule
  there, never in one of them.
- **`runtime/shared/` imports nothing outside its folder** (types aside): it
  runs in Nitro, the browser and the unit tests.
- **No code.** No expressions, `v-for`, `v-if` or events; `<script setup>` holds
  literal constants. Interactivity is a mechanic plus CSS. A need for behaviour
  becomes a mechanic, not a way to run code.
- **Confined CSS.** No `url()` or other fetching functions, no `@import`,
  `@font-face`, `@layer`, `@property`; at-rules from `ALLOWED_AT_RULES`
  (`@editing { }` applies in the editor only). The top layer only through
  `<Dialog>` and `<Popover>`. Sources up to 128 KB (`MAX_SOURCE_BYTES` in
  `runtime/server/compiler/parse.ts`).
- **Reserved ids:** `isReservedId()` plus the app's root and teleport ids
  (`build/templates/config.ts`).
- **CSP:** style attributes (`style="--i: 3"`) need
  `style-src-attr 'unsafe-inline'`; `<style>` elements take the page's nonce.
  The editor's start checks warn in a banner when style attributes are blocked
  or `crypto.subtle` is missing (an http origin).
- **Keys:** the private key is only in Nuxt's server; each environment has its
  own pair; signed values are never committed (the bake signs fixtures).

## Nothing stored goes blank

What a page once rendered keeps rendering.

- `COMPOSITION_FORMAT_VERSION` is the format the compiler writes and the
  renderer reads (`readCompiled` in `runtime/shared/convert.ts`); a higher one
  is `'newer'`, a tab from before a deploy. Until the first release, the format
  changes freely, without converters or old fields: the bakes compile the
  fixtures again.
- After it, a format change keeps what's stored rendering: bump the version,
  convert the older ones in `readCompiled`, keep writing the old version for
  trees that don't need the new one (a tab from before the deploy still renders
  them), and test an old value in `runtime/shared/render.spec.ts`.
- Values the page decides render at render time: token values, image sizes
  (`runtime/shared/placement.ts`, from `measured` and the frame; without a
  measurement, the frame's width, lazily), the site's controls. A changed theme
  or frame needs no compile. A changed list of site classes does: stored outputs
  keep their renamed classes until compiled again.

| Outcome (`verifyComposition`)                          | Renders                            |
| ------------------------------------------------------ | ---------------------------------- |
| `verified`                                             | the composition                    |
| `revoked` (kid in `revokedKeys`)                       | the tree without its CSS           |
| `invalid` (no key verifies)                            | nothing                            |
| `unsupported` (no WebCrypto)                           | nothing                            |
| a newer format (`'newer'`, a tab from before a deploy) | nothing until the page is reloaded |

`CompositionNotice` says why, while editing only. Who may write compositions
fixes `invalid` and `revoked` with "Compile again" in the composition's overlay
(`runtime/editor/CompositionEditor/State`): it compiles the stored source anew,
signs it with the environment's current private key and measures its images.
It's always offered, so it also measures a composition without a measurement
(the bakes', or a write that couldn't measure); without a token for compositions
it's disabled.

## Components and mechanics

- **Files:** `components/<Tag>/definition.ts`, `render.vue`, `guide.md`, in
  `runtime/blokkli/composition/` (blökkli's) or a project's
  `blokkli/composition/`. The tag is the first argument of
  `defineCompositionComponent('Tabs', …)`; the folder is named after it, but the
  argument counts. A component with `parent` (`Tab`, `Slide`, `Option`) has no
  `render.vue`: its parent renders it from `items`. blökkli's `<Icon>` is left
  out when the project has no `icons.ts`.
- **The definition** (`CompositionComponentDefinition` in `runtime/types.ts`):
  props (`string`, `text`, `number`, `time`, `datetime`, `boolean`, `enum`),
  slots (`flow` or `trigger` content, `replaces`, `requires`,
  `paragraphs: false`), `parent`, `inside`, `children`, `root`, `panel`. The
  compiler and the renderer's check both read it.
- **The render component** gets the props; a `text` prop as a `CompositionText`
  (`{ name?, value }`): render it with `TextSpan`, which makes a named one
  editable. Items' slots render with `<ItemSlot :render="item.slots.x" />`.
- **While editing,** a component that hides content (an inactive panel, a closed
  overlay, another step) shows the selected block: `onReveal()`,
  `onSelection()`, `holderIndex()`; `useOneAtATime()` for widgets with triggers.
  The same handlers get an element that the editor asks to be shown (its
  `reveal` event, which `CompositionRenderer` listens to: the text of a change
  that is being approved), so they may assume nothing about an element but where
  it is (`contains`). Its buttons take `v-blokkli-clickable`
  (`docs/define-blokkli/clickable.md`), or a click selects instead.
- **Controls** (prev, next, close, handle) carry `data-bkc-control`; the site
  styles them through the composition adapter's `styles`, and `unstyled` opts a
  mechanic out.
- **`guide.md`** is the agent's whole text about the component: what it's for,
  its parts and states to style, an example.
- **The accessibility check:** the renderer's wrapper has the class
  `bk-analyze-full`, so the editor's axe analyzer applies every rule inside a
  composition, its placed paragraphs included (elsewhere only the rules that the
  content decides, `analyzers/helpers/axeScope.ts`): the agent wrote the markup
  and the CSS and can fix them. `get_page_issues` reports the findings, and so
  does every write of the agent (below). axe checks what is rendered: not a
  closed dialog, nor a tab that isn't shown.
- Tests: `runtime/blokkli/composition/components/definitions.spec.ts`, the
  mechanics' specs, and
  `test/e2e-drupal/features/composition/own-component.test.ts` (the sandbox's
  `<Flip>`).

## The project's side

A project's files live in `<rootDir>/blokkli/composition/` (`tokens.ts`,
`site.md`, `icons.ts`, `adapter.ts`, `components/`); each replaces blökkli's of
the same name, a component by its tag. The collector also accepts `.js` names:
from the package, blökkli's own files are built JavaScript. What each file
holds, the composition paragraph's component, the promoted types and the CSP are
in the docs (`docs/modules/composition/setup.md`, `site.md`, `components.md`);
the sandbox is the reference (`sandbox/frontend/blokkli/composition/`,
`sandbox/frontend/app/components/Paragraph/BlokkliComposition/`,
`Paragraph/{Image,Link}/Composition.vue`). A change to what projects write goes
into the docs and `skills/blokkli-setup-compositions/` too.

## Texts

- `collectTexts()` (`runtime/shared/texts.ts`) finds a tree's texts: references,
  `v-html`, text attributes (`title`, `aria-label`), and text props. A required
  `text` prop makes its text required.
- A text can have several places, all of them plain or all markup: `texts.fri`
  as a tab's label and as its column's heading. It has one key, one row in the
  overlay and one translation, and editors edit it in each place. The Vue `key`
  of an element that shows a text is the text's name: the directive reads the
  name only when the element is created.
- The editor edits each as `<field>:<key>`; `runtime/editor/texts.ts` registers
  the resolver (`types.addBlockTextsResolver`), and a markup text opens in a
  frame.
- Translations: the structure is shared by every language, the texts are per
  language (the option type is `translatable`). Drupal marks a text outdated per
  text and deletes a key the source dropped, in every language.
- Markup texts need the texts field's format setting in Drupal; without one, a
  composition has plain texts only.
- The texts field type is the main module's (`ParagraphsBlokkliTexts…`, shared
  with fragments).

## The agent

| Tool                    | Needs on the adapter                                        |
| ----------------------- | ----------------------------------------------------------- |
| `get_composition_guide` | —                                                           |
| `get_composition`       | `getCompositionSource`                                      |
| `get_composition_html`  | —                                                           |
| `create_composition`    | `getAuthToken`, `addComposition`                            |
| `update_composition`    | `getAuthToken`, `updateComposition`                         |
| `edit_composition`      | `getAuthToken`, `updateComposition`, `getCompositionSource` |

- Every user has the six tools: a conversation's tools are the same for
  everybody on a site (the agent skill, "Tool System"), so none has an
  `isAvailable` for the permission. Without `write_compositions`,
  `get_composition_guide` and the three tools that write refuse at the start of
  `execute` (`writeDenied` in `runtime/agent/composition.ts`: an error with
  `denied: true`, before a token is asked for or anything compiled), and
  `get_composition` and `get_composition_html` answer. The skill says so too.
- `create_composition`, `update_composition` (the whole source) and
  `edit_composition` (strings of it replaced) work in editing mode only. The
  skill `runtime/blokkli/skills/composition.ts` loads what writing a new one
  takes (`get_composition_guide`, `create_composition`) and `edit_composition`,
  for the fix after a look at it: in the model test, that fix took a response
  that only loaded the tool. Its text names the others, and the model loads them
  when a task needs them.
- **The agent looks at what it wrote.** The skill also loads the agent module's
  `take_screenshot` and has a step that says when to look (once after a write,
  on the desktop and on the phone; again after a fix, three times at most). Only
  where the site's default model takes images (`takesImages(models)`): without
  it the tool isn't declared, and the server leaves it out of what the skill
  loads. The skill reads that inside `getContents` (`lastSteps()`), never at the
  file's top: the build's `agent-server` imports the skills, and `models` isn't
  initialised when the file loads. The step's words were checked with the model
  (the agent's model test, "Looking at the page" and "A custom section").
- **Placed paragraphs are marked in the preview:** `CompositionNodes` gives a
  placed paragraph's element `data-bk-uuid` there, as a field does for its
  blocks, so that the preview (and a screenshot) finds it.
- `edit_composition` takes its changes as a list (`edits`), applied in order,
  each to the source as the ones before it left it (`applyEdits` in the agent
  module's `runtime/shared/textEdits.ts`, which `retry_tool_call` uses too; the
  composition's hints and `changedParts` are in `runtime/agent/edits.ts`). All
  or nothing: when one doesn't apply, nothing is written, and the error names
  every edit that doesn't. Then one write: one compile, one mutation, one step
  to undo.
- **The model reads a composition once.** A read's result stays in the
  conversation as it was. An edit's result shows what it changed (`changed`,
  from `changedParts`): the lines where `new_string` differs from `old_string`
  with 10 around them, a long change by its ends, the whole source when that is
  most of it. Every write returns the source's `version` (its scope), and so
  does `get_composition`.
- `update_composition` takes that `version` and refuses another than the stored
  output's (`storedVersion` in `runtime/agent/source.ts`): the source changed
  since, by an edit, an undo or a write from elsewhere. Without an output to
  read there is nothing to check; an unpaired source's error names the version
  to write with. `edit_composition` needs none: it applies to the current
  source.
- A write compiles first (`runtime/agent/write.ts`): errors refuse it with the
  line, the line's text (`runtime/agent/messages.ts`: the model can't count to a
  line of a source it has only seen parts of) and what to use instead; warnings
  pass along (raw values next to tokens in
  `runtime/server/compiler/warnings.ts`, declarations the browser rejects in
  `runtime/agent/declarations.ts`). A structure the HTML parser would rewrite is
  refused (`runtime/agent/nesting.ts`), since hydration would rebuild it.
- Then it measures (`runtime/editor/measure/`): the composition renders on the
  entity's page in core's measuring mode, with stand-ins for the placed
  paragraphs, at every width any frame gives it. Only in a field of the entity
  (`placeOf`). It never refuses a write: a failure is a note, a box that takes
  its width from its content or from the window a warning.
- A placed paragraph's tag holds only `key`, `class` and `id`; its fields go
  beside the source in `paragraphs` (`runtime/agent/schemas.ts`), in
  add_paragraphs' shape. `runtime/agent/children.ts` checks them and computes
  the children for the one mutation; `get_composition` returns the current ones
  (`runtime/agent/source.ts`).
- `create_composition` and `update_composition` take the paragraph's own
  `options` (the frame, when `tokens.ts` has one per option value), checked
  against its type (`runtime/agent/options.ts`) and sent in the same mutation;
  `edit_composition` doesn't (a frame change alone is `set_paragraph_options`).
  `get_composition` reports the frame's value.
- **A write returns what the editor's checks flag in the composition**
  (`issues`, in the shape of `get_page_issues`; `runtime/agent/checks.ts`). Once
  the change is saved (the action's `after`), it waits until the page shows the
  new output (the wrapper with the version's scope, and its CSS in the head:
  `helpers/headStyle.ts`, as the renderer's `onReady`), then runs every analyzer
  within the composition and its placed paragraphs. An edit and an update run
  them before the write too and return only what the write brought. Nothing in
  the result when nothing is flagged. The page shows without the artboard for a
  moment at each run (axe needs the raw page). The skill's step 5 says what to
  do with them; the agent's model test has a case that writes a composition with
  findings.
- Tests: `runtime/agent/agent.spec.ts`, `runtime/agent/edits.spec.ts`,
  `runtime/agent/messages.spec.ts`,
  `test/e2e-drupal/features/agent/tools/composition.test.ts`,
  `composition-checks.test.ts` (a write's `issues`) and
  `composition-texts.test.ts`, `features/agent/composition-read.test.ts` (what
  the model still sees of a read after an edit; the `agent-e2e-testing` skill)
  and `features/agent/composition-permission.test.ts` (a user who may not write
  compositions).

## Drupal

`paragraphs_blokkli_composition` (its README has the details):

- the type `blokkli_composition`, its fields `field_blokkli_composition_parts`
  and `field_blokkli_composition_texts`;
- the permission "Write blökkli compositions", and the token purpose
  `composition` (`AuthTokenHooks`): the compile route signs only with such a
  token;
- the mutations `add_composition` and `update_composition`: the output, the
  source, the text keys, the composition's own options (its frame, `options`)
  and every placed paragraph in one mutation. Drupal never parses the output;
- the source in behavior settings, read by the editor through
  `compositionSource(uuid)` on the edit state.

On the frontend:
`src/modules/drupal/graphql/mutations/{add,update}_composition.graphql`,
`features/composition.graphql` (registered when the edit state has
`compositionSource`), `features/authToken.graphql`; the adapter methods are in
`src/modules/drupal/runtime/adapter/index.ts`, typed in
`runtime/helpers/adapterTypes.ts`. Kernel tests are in the submodule's
`modules/paragraphs_blokkli_composition/tests/`; run them with the module's own
ddev (its `CLAUDE.md`). The schema loop: the `drupal` and `sandbox` skills.

## Keys, the token and the CLI

- The CLI is `blokkli` (`src/cli/index.ts`, citty): in this repo
  `bun run blokkli …` (the source), in a project `npx blokkli …`
  (`bin/blokkli.mjs`, the build in `dist/cli/`). Its commands import the
  runtime's built files from `dist/` (an external in `build.config.ts`), not
  copies.
- `bun run composition:keys` (`blokkli composition keys`) prints
  `NUXT_BLOKKLI_COMPOSITION_PRIVATE_KEY` (PKCS#8, base64) and
  `NUXT_PUBLIC_BLOKKLI_COMPOSITION_PUBLIC_KEYS` (`[{ kid, spki }]`).
- To rotate, replace the private key and add the new public key to the list,
  keeping the old one: what it signed still verifies. To revoke, put its kid in
  the public runtime config's `blokkli.composition.revokedKeys`; "Compile again"
  then signs those compositions with the current key.
- The compile route takes a token for the purpose `composition`:
  `<ts>:<nonce>:<purpose>:<hmac>` with `NUXT_BLOKKLI_AUTH_SECRET`, which equals
  Drupal's `auth_secret`; valid five minutes
  (`src/runtime/server/helpers/authToken.ts`). `runtime/helpers/compile.ts`
  keeps one for four minutes and asks again once after a 401. Answers: 401
  (token), 400 (source, or nuxt-security's validator), 503 (no private key).
- `bun run blokkli composition compile [--url] [--out] [--strict] <files>` signs
  `.composition` files through a running app's route, with a token it makes from
  the secret. `--strict` fails on warnings.
- In the sandbox, secrets go through `ddev dotenv` (the `sandbox` skill).

## Tests and fixtures

- Unit: `runtime/server/compiler/compile.spec.ts` (fixtures in `__fixtures__/`),
  `runtime/shared/render.spec.ts` (verifying, reading the format, the renderer's
  checks), `runtime/shared/{placement,measured,frame}.spec.ts`,
  `runtime/editor/measure/*.spec.ts`, `runtime/shared/datetime.spec.ts`, the
  mechanics' specs, `runtime/components/CompositionNodes/texts.spec.ts`,
  `runtime/helpers/index.spec.ts`, `cli/*.spec.ts`;
  `runtime/shared/render.bench.ts` measures rendering (2026-12-05, the jubilee
  page's seven compositions: 0.94 ms in Node from the stored strings to the
  checked tree and CSS; in a production build, server rendering and the browser
  cost no more than the larger DOM).
- E2E: `test/e2e-drupal/features/composition/` (`seeded`, `texts`, `outdated`,
  `own-component`, `measure`, `measured`: the measurement, and a visitor's
  `sizes` against the drawn widths), helpers in `support/composition.ts`.
- Fixtures are sources, never signed values:
  `sandbox/drupal/content/compositions/` (the jubilee page) and
  `test/e2e-drupal/content/compositions/`; a node names one
  (`composition: <name>`, `sandbox/drupal/content/README.md`). The bakes compile
  them with `--strict` (`.ddev/compile-compositions.sh`): a new warning fails
  the bake.
- **The model test** (`model-test/`, next to this skill): four briefs, and how
  to check with a model that a change to what the agent reads (the guide, a
  component's `guide.md`, the sandbox's `site.md`) still yields good sources.
- E2E rebakes by itself when the compiler, `runtime/shared/`, the sandbox's
  `blokkli/composition/` or the promoted types change (`globalSetup.ts` hashes
  them). The dev site needs `ddev bake` (the `sandbox` skill).

## Limits

- `<CountTo>` and `<Countdown>` render on the client only.
- Scroll-driven reveals need `animation-timeline`, which Firefox lacks.
- A text reference is an element's whole content: a sentence around an inline
  component is split into several texts.
- Editors can't move, delete, duplicate or convert a placed paragraph, nor drop
  anything into a composition.
