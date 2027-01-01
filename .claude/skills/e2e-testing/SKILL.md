---
description:
  blökkli Playwright E2E tests against Drupal sandboxes (`test/e2e-drupal/`) —
  shared-page pattern, `data-test` contract, helpers, canvas drag, cleanup
  checklist. Use when writing, debugging, or running E2E tests.
---

# E2E Testing Skill

Vitest + `@nuxt/test-utils/e2e` driving a real Playwright `Page` against the
live editor, on a sandbox of the ddev site: the Drupal adapter, and Drupal
stores every mutation. Catches what unit tests can't: canvas, pointer gestures,
frame-timed drop logic, DOM lifecycle.

- Specs: `test/e2e-drupal/*.test.ts`, feature specs under
  `test/e2e-drupal/features/*/`.
- Helpers: `test/e2e-drupal/support/` (no barrel — import direct from each
  module). Modules: `session`, `sandbox`, `mutations`, `blocks`, `editable`,
  `diff`, `events`, `toolbar`, `menu`, `sidebar`, `overlays`, `options`,
  `preview`, `schedule`, `publish`, `selection`, `clipboard`, `bundleSelector`,
  `history`, `itemActions`, `keyboard`, `translations`, `agent`, `charts`,
  `complexOptions`, `commands`, `dropAreas`, `droppable`, `library`, `drupal`,
  `pointer`, `readability`.
- Fixtures: `test/e2e-drupal/content` (see "Fixtures" below).

For the agent's tests (`features/agent/`) see `/agent-e2e-testing` — covers the
`tools/` (call one tool, no LLM) vs full-flow (drive the loop via the mock LLM
provider) split, the mock script grammar, and the agent-specific support
helpers.

**Extract to `support/` when used by 2+ files** (and refactor existing callers
onto it — don't leave a copy behind). One-file-only helpers stay local.

## Running

On the host, with ddev running: `bun run test:e2e-drupal [files]`, or
`bun run verify -- e2e-drupal`. How the sandboxes, their template and the fakes
for DeepL and the agent work: the `sandbox` skill, "E2E tests".

To debug, reproduce in a sandbox of your own
(`ddev drush blokkli-sandbox:create a1`, then
`ddev drush uli --uri=https://a1.blokkli.ddev.site`) instead of looping the
test, then lock the recipe into a spec.

## Page lifecycle: share, don't reopen

**One editor page per file.** Opening the editor costs a login and a full
hydration (`__BLOKKLI__.app` mount + `[data-test="init-overlay"]` detach). 6
tests × open = seconds wasted vs one `beforeAll`. The exception: a test of the
hydration needs a page of its own, since a page hydrates once
(`features/hydration`); an anonymous page rendered on the server is cheap.

```ts
describe('Something', async () => {
  const sandbox = workerSandbox()
  await setup({ host: sandboxHost(sandbox) })

  let page: Page

  beforeAll(async () => {
    resetSandbox(sandbox)
    page = await openEditor(sandbox, 'Anna Keller', BLOCKS_EDITOR_PATH)
  })

  afterAll(async () => {
    await page.close()
  })

  afterEach(async () => {
    /* cheap reset, see checklist */
  })
})
```

**Each spec file resets its sandbox in `beforeAll`.** Between the tests of a
file, state carries over. A reset ends the session: close the page before it and
open a new one after it.

**Make accumulating state harmless** one of two ways:

1. **`addBlock` per test, find by uuid-diff** —
   `uuidsAfter.find(u => !uuidsBefore.includes(u))`. Selection isn't reliably
   replaced on shared pages.
2. **Shared fixture, different axes per test** — one seeded widget, each test
   mutates a different option key. See `features/options/mutations.test.ts`.

**Parallel pages when state can't be reset cheaply.** Permissions, the published
status and schedules are read once at editor init. Open the variants in parallel
in `beforeAll` — another user, or another seeded node — and clean them in
parallel in `afterEach`. See `features/delete`, `duplicate`, `entity-title`,
`publish`.

**Test ordering matters.** State-flipping tests (`takeOwnership`, submitting a
`publishOn` that changes a dialog default) run LAST in their page. Comment why
so reorder-by-mistake doesn't break it.

## Per-test reset checklist

`afterEach` must restore anything that's not auto-cleared:

| State                                                                                   | Reset                                                                                         |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Selection                                                                               | `emitEvent(page, 'select:unselect')`                                                          |
| Form overlay / dialog                                                                   | `closeFormOverlay(page, id)` or `emitEvent(page, 'overlay:close')`                            |
| Toast (6.1s timer, intercepts bottom-toolbar clicks)                                    | `dismissMessages(page)`                                                                       |
| Lingering drag                                                                          | `if (await withApp(page, a => a.selection.isDragging.value)) emitEvent(page, 'dragging:end')` |
| App menu                                                                                | `closeAppMenu(page)`                                                                          |
| `BlokkliTransition` leave-DOM ghost (e.g. `BundleSelector` via `caret-tooltip`, ~150ms) | `loc.waitFor({ state: 'detached' })`                                                          |
| An approval of text changes left open                                                   | `cancelLeftoverDiff(page)`                                                                    |

### Reset without reloading

`page.reload()` re-hydrates the editor. Almost always wrong.

- **The edit state's mutations:** `revertAllChanges(page)` discards them (the
  editor's "Discard"), a round trip instead of a reset and a new login.
- **Feature localStorage** (e.g. `blokkli:commentsShowResolved:<context>`,
  `blokkli:commandPaletteFrequency`) — clear the keys; reload only if read at
  mount.
- **Per-language tests**: open the translation's path directly
  (`editorPath('/de/bibliothek', 'translated')`). The "forbidden in translating
  mode" comment refers to the UI add-list — `addBlock` (adapter call) works in
  any language.

## Test seams: `window.__BLOKKLI__`

- **`.app`** — full `BlokkliApp` from `useBlokkli()`. Drive and assert. It's
  there while an editor is open: an editor that closes takes it away, also when
  the page stays (another tab took the editor over).
- **`.test`** — the API of the `test-cases` feature (below). Each case is a
  component inside the feature's `PluginSidebar`, so its API only registers once
  you `openSidebar(page, 'test-cases')`. `.test` is `{}` before that.

**Use `withApp(page, fn)`** for awaited reads/actions — `fn` gets a typed
`BlokkliApp` via JSHandle. No `window.__BLOKKLI__!.app!` casts; no local
re-declaration of the global.

```ts
const count = await withApp(page, (app) => app.state.getAllUuids().length)
```

For a listener registered before the action:

```ts
const opened = nextEditableOpen(page) // started, NOT awaited
await dragNewBlockIntoPage(page, 'title')
expect(await opened).toBe('title')
```

## What Drupal stored

`nextMutation(page, 'pbUpdateParagraphOption')` (`support/mutations.ts`) waits
for the next request of that mutation and returns its variables, typed by the
GraphQL operations; an optional filter waits for a matching one. Start it before
the action, await it after; then reload to see what Drupal stored. That nothing
was sent: `countMutations(page, name)` returns a counter of the mutation's
requests from then on. `storedFieldValue(page, uuid, field)` reads the raw value
the adapter supplies, not the rendered one.

What Drupal must refuse by itself: `askDrupal(page, query, variables)`
(`support/drupal.ts`) sends any GraphQL document to Drupal as the page's user,
the way Nuxt's server passes the cookie on, past nginx's block of the endpoint.
`features/preview-grant` and `features/ownership` check what a visitor or a
non-owner gets with it.

## The CSP check

The frontend sends a strict Content-Security-Policy (the sandbox skill,
"Requests"). A test fails on any violation of it that isn't known:
`support/csp.ts` records the violations of every document of a page, and
`setup.ts` checks after every test and every file. `openEditor` and `openPage`
install it; a page made with `createPage` needs `installCspCheck(page)`.

- `KNOWN` lists violations that stay until their fix, each with its fix. What
  violates the policy: a `<style>` element or a `style` attribute in markup
  (`v-html`, the SVG icons), `new Function`, an image from another host. Vue's
  `:style` and `v-show` are fine in the browser, but a page that Nuxt renders on
  the server (an anonymous visitor's) has them as attributes in its markup: use
  a class there (`hidden`).
- The build enforces Trusted Types. The editor's code passes markup through
  `helpers/html` (`parseHtmlDocument()`, `setSanitizedHtml()`, …), which has its
  policy. A string given to `innerHTML` or `DOMParser` goes to the page's
  `default` policy instead: the check records every call of it, and only the
  dependencies' (`DEPENDENCIES`: TipTap, turndown, ECharts) are expected.
- Markup can't run script under the policy: a place that renders content as
  markup shows up as a blocked inline handler, rather than as a canary that ran.
- The dev server allows inline styles (Nuxt devtools, the error overlay), so a
  style violation only fails against the build, which GitHub runs.

## `data-test-*` — the DOM contract

**Specs select on `data-test-*` ONLY.** No ids, no `bk-*` classes (mangled), no
tag/role/text selectors, no `[class*="…"]` substrings. Need an element? Add a
`data-test` to the (shared) component. Legitimate non-`data-test` selectors:
`data-bk-uuid`, `data-bk-diff-active` (runtime contracts, never mangled),
`ins`/`del` (HTML diff inside contenteditable), CKEditor classes (third-party).

**Adding a `data-test` is the right move 90% of the time.** Real cases: shared
`BannerInner` action button → `data-test="banner-button"` (scoped at call site
to outer banner `data-test`); `Form/Toggle`'s `sr-only` input →
`data-test="form-toggle-input"`; row checkboxes →
`data-test="<feature>-row-checkbox"`; shared shells with several variants → one
fixed `data-test="<thing>-button"` disambiguated by parent scope. **Don't pick a
name that collides with prefix matchers** (`crumb-button`, not
`breadcrumb-button`, when parents are `[data-test^="breadcrumb-"]`).

Conventions: `data-test="<feature>-<thing>"`, parametrised by id where many
(`dialog-<id>`, `option-<property>`). Store assertable values in the attribute
(`data-test-scheduled-date="<ISO>"`) — visible text is locale-formatted.

**Boolean `:data-test-x="bool"` renders in BOTH states** — `false` serialises to
`"false"`, not dropped (only `null`/`undefined` drop). So `[data-test-x]`
matches either; assert exact: `getAttribute === 'true'`.

**Generic hooks on shared inputs — scope, don't parametrise.** Fixed
`data-test="textarea"` on `Form/Textarea`; disambiguate at call site:
`dialog(page, 'publish').locator('[data-test="textarea"]')`.

## Key helpers

- `openEditor(sandbox, user, path, { mockScript?, timezoneId?, localStorage? })`
  — logs the user in, pre-dismisses the `agent`/`tour` popups, always gives the
  agent a mock script (default `[]`; `[{ type: 'restore' }]` to test the restore
  of a conversation), waits for the editor. It answers requests to YouTube's
  image host (the clipboard's thumbnails) with an image of the fixtures. It and
  `openPage` turn Nuxt DevTools off: its panel can throw, and Nuxt's dev error
  layer then takes the clicks.
- `openTab(page, address?)` — another tab of the page's browser, with its
  session, storage and locks: every other page of the tests is a browser of its
  own. The page has to come from `openEditor` with `tabs: true`, and its browser
  is closed with `page.context().close()`. It doesn't wait for the editor: a
  second tab on the same page shows a notice instead (`features/edit-lock`).
- `openPage(sandbox, user, path)` — logs the user in and opens the path outside
  the editor, e.g. to check what visitors see.
- `openAnonymousPage(sandbox, { public?, viewport? })` — a page without a
  session: Nuxt renders it on the server. `public` sends the cookie with which
  an E2E sandbox lets anonymous visitors in (the `sandbox` skill, "E2E tests");
  without it, the visitor gets the private page (403). It doesn't navigate, so
  that listeners come first; its `goto` waits with `{ waitUntil: 'hydration' }`.
- `editorPath('/en/blocks', 'blocks')` — a seeded node's path in the editor;
  `BLOCKS_EDITOR_PATH` is that one. `support/sandbox.ts` has the reset, the
  login path and `seedUuid()`.
- `claimEditState(sandbox, user, path)` — makes the user the owner of the node's
  edit state (they open the editor and close it).
- `waitForEditorReady(page)` — re-runnable after a test-driven `page.goto`.
- `withApp`, `setFixedTime`, `nextEditableOpen`, `blockCount`, `getHostContext`.
- `addBlock(page, { bundle, fieldName, entityUuid? })` → uuid. **The cheap way
  to get a pending mutation.** Use this, not `dragNewBlockIntoPage`, unless the
  drag gesture is what's under test. No canvas, no editable overlay to clean.
- `pageStructure(page, { rootField?, entityUuid? })` →
  `Array<{ bundle, props?, fields? }>`. The host entity's block tree,
  recursively, with editContext keys + non-content props filtered out (only
  primitive-typed props remain). Pair with `toMatchInlineSnapshot` to assert a
  whole post-mutation tree in one shot instead of N individual `expect`s.
- `toolbarButton`, `undo`, `openAppMenu`, `closeAppMenu`, `appMenuButton`,
  `openSidebar`, `dialog`, `dialogSubmit`, `closeFormOverlay`,
  `dismissMessages`, `plaintextEditor`.
- Editable: `openEditableField`, `editableText`, `waitForEditableText`.
- The approval of text changes (`support/diff.ts`): `runDiffApproval`,
  `applyFieldDiff`, `applyChunkFieldDiff` and `runFieldsDiffApproval` open one
  from the Test Cases sidebar (an agent tool: `runComponentTool`); `applyDiff`,
  `cancelDiff` and `editDiff` click in its panel. End an approval with
  `applyDiff` or `cancelDiff`, not with a click of your own: after "Apply" the
  panel slides out for 300 ms with all its hooks (after "Cancel" it's gone at
  once), and the two wait until it's gone. An approval that opens meanwhile
  would otherwise be a second match of every locator. The panel (`diffPanel`,
  `data-test="diff-approval-panel"`) lists every change as a row (`diffRows`,
  `currentDiffRow`, `diffSegmentRow`; `diffGroup(page, uuid)` is a block's):
  `data-test-key`, `-active`, `-selected`, `-kind`, `-shown`, `-can-show`.
  `toggleDiffRow(row)` and `rejectDiffSegment` click a row's square; a rejection
  by a click puts the cursor into the reason's field (`diff-approval-reason`, or
  `diff-approval-shared-reason` when all of a block's changes are rejected), so
  keys pressed after it are typed there. On the page, only a change whose field
  has an element has a rectangle (`diff-approval-highlight-item`); the current
  one without has `diff-approval-marker`. In an `afterEach`:
  `cancelLeftoverDiff(page)`.
  - A change that the page doesn't show (`data-test-shown="false"`: another
    image of a slider, a composition's other tab or closed dialog) is shown once
    it's the current one, a render and two frames later: poll what follows a go
    (`diff-approval-show.test.ts`). The approval then scrolls to it, so another
    change's rectangle can be out of view: click it through
    `diff-approval-highlight-activate` with `dispatchEvent('click')`.
  - `-shown` is what the page shows right now. The note "Not shown on the page"
    is `data-test-can-show="false"`: only a change that the page can't show at
    all has it (the Structure view, a field that nothing renders, one that
    stayed out of sight when it was the current change).
  - A field of `runFieldsDiffApproval` can name its own block (`uuid`), for an
    approval with the changes of several blocks.
- `getPreviewFrame(page)` — preview iframe `Frame`, gated on hydration.
- `dragNewBlockIntoPage(page, bundle, { fieldName, entityUuid? })` — real
  pointer drag onto a canvas-rendered drop slot. Use ONLY when the drag gesture
  is what's under test (the helper encapsulates the gesture; for drop-handler
  logic alone, see `app.dragdrop.getDropHandler(...)` below).

Where a helper takes a field, it defaults to `field_paragraphs`.

## Assertions

- **Outcomes, not just events.** For `addBehaviour: 'editable:<field>'`, assert
  `plaintextEditor` is visible AND `document.activeElement`, not just that
  `editable:open` fired.
- **Real interactions over event-bus shortcuts** when the interaction is what's
  under test. Drag E2E surfaced a real `addBehaviour` race.
- **Locator is always truthy** — assert `await locator.count()` /
  `expect.poll(() => blockCount(page))`.
- **No translation dependencies.** Assert locale-independent facts: structure,
  `data-test-*` raw values, stable substrings (e.g. `'2026'`). Never read `$t`
  to build expected strings.
- **Waiting:** a change goes through Drupal, so `expect.poll`'s default second
  can be too short: wait for its mutation (`nextMutation`) before asserting.
  Options are stored when the paragraph is deselected (or an action runs); the
  editor and the preview have them before.
- **TRAP: not `@playwright/test`.** Web-first matchers DON'T EXIST —
  `expect(loc).toBeDisabled()` throws `Invalid Chai property`. Read state off
  the Locator and assert the boolean with `expect.poll`:
  ```ts
  await expect.poll(() => loc.isDisabled()).toBe(true)
  expect(await loc.isVisible()).toBe(true)
  ```
  To wait, use `loc.waitFor({ state: 'visible' | 'hidden' | 'detached' })`.

## The sandbox's content and users

- **Users** (`content/users.yml`, typed as `TestUser`): Anna Keller and Lea
  Steiner (`content_editor`), Marc Brunner (`reviewer`), Élodie Favre
  (`translator`), Jonas Weber (`restricted_editor`), Sara Gerber
  (`comment_reader`: a reviewer who may read comments but not post them) and
  David Meier (`comment_administrator`: a reviewer who administers comments,
  without the permissions to view or post them); these two roles come from the
  test module, and have no list of all pages ("Switch page", "Import from an
  existing page"). Jonas may not change a page's published status: he can't
  publish what is unpublished (the editors and Élodie can). Tim Fischer
  (`field_restricted_editor`, also from the test module) is an editor who may
  not edit some fields (`FieldAccessHooks`): a page's `field_aside`, an
  editorial page's options, the columns' `field_right`, and the widget's
  `field_title` and `field_media_items`. All have an English UI. Whoever opens a
  node's editor first owns its edit state; another user gets a read-only editor.
  Test permissions with users of other roles: there are no permission overrides.
- **Drupal's names:** fields are `field_paragraphs`, `field_text`, …; bundles
  are the paragraph types.
- **Harmless choices:** a test that would run "whatever comes first" (the
  palette's first command, …) picks one by its ID: Drupal publishes or discards
  as readily as anything else.
- **Pinned dates** must be in the future: Drupal rejects a schedule less than 2
  minutes after its own time.
- **The content model:** a `page` allows neither `section`, `call_to_action` nor
  `story`, an `editorial` node does; only editorial and office nodes allow
  fragments (the front page, `home`, is editorial). The story
  (`Paragraph/Story`) renders its shown section itself while editing
  (`proxy-mode="slot"`), and the other ones hidden: count what a test sees with
  `isVisible()`. Its fixture is `nodes/story.yml`, a story per layout (split,
  images, tabs; `features/pager/scene.test.ts`). While editing, a `page` always
  shows an H2 ("Related topics"); blökkli doesn't manage its `field_related`:
  the editor shows it as it's stored, and it takes no paragraphs. Text fields
  are `frame`, string fields `plain`; a paragraph's `field_title` holds 255
  characters at most. A converted paragraph gets a new UUID.
- **Media:** numeric IDs follow the order of creation; don't rely on them.
  Adding one through the adapter needs its ID: find it in the media library by
  its name (`mediaLibraryGetResults`, see `features/analyze/alt-text`).
- **Fixtures:** add what a spec needs to `test/e2e-drupal/content` when the spec
  comes, in the seed format (`sandbox/drupal/content/README.md`); the next run
  rebakes. Reuse a node whose content fits; changing one means running the specs
  that use its key. Give a paragraph a `key` to find it:
  `seedUuid('paragraph', key)` (media: `seedUuid('media', key)`, files in
  `content/files/`). For content the site doesn't allow, mark the entity
  `invalid: true` (e.g. `nodes/broken.yml`, a title in a gallery): the seed then
  skips its checks. A paragraph with plain values has no translation, even in a
  translated node (`nodes/notices.yml`); `outdated: [de]` flags a translation as
  outdated (`nodes/waste-collection.yml`). Each translation of a page has a
  status of its own (`status: { en: true, de: false }`,
  `nodes/status-per-language.yml`, `unpublished-translations.yml`,
  `original-unpublished.yml`); the translations of a news item share one
  (`nodes/shared-status.yml`, unpublished: `shared-draft.yml`). A paragraph's
  status and dates are per language too; `null` leaves a field empty in its
  language (`nodes/scheduled-text.yml`: a text scheduled in English only).
  `deleted: true` on a user or node deletes it after seeding, leaving its
  comments without an author or its notifications without a page (`users.yml`:
  Nora Huber, `nodes/removed.yml`).
- **The widget** (`sandbox/frontend/app/components/Paragraph/Widget`): a
  paragraph type for the tests only. It has an option of every type, each value
  in a cell of its own (`data-test="widget-option-<key>"`), a `field_title`
  bound to an element (to a second one when the link has a URI), a `field_lead`
  that is only prop-mapped, a `field_link` with a title (`field_link.title`),
  and documents and links that take several values (`field_media_items`,
  `field_link_items`; an entity mapping allows documents in the links, so a
  dropped document can also become a widget). Its documents are shown in three
  places: a hidden one, the main one (`widget-media-items`) and one below the
  options (`widget-media-again`), for `features/droppable-field-edit/places`.
  Only E2E sandboxes allow it, on pages. Seeded ones are on `nodes/widgets.yml`;
  `setupWidget(page)` adds one. A new option type goes here first.
- **The page of the editable fields** (`nodes/editables.yml`,
  `/en/editable-fields`): two titles, a text and a widget with three documents,
  for what the pointer does with a field (`features/editable-field/open`,
  `features/droppable-field-edit/overlay`). The fragment `editable_component`
  (`nodes/editable-component.yml`) shows its texts with `<BlokkliEditable>`. The
  fragment `repeated_texts` (`nodes/repeated-texts.yml`, `/en/repeated-texts`)
  shows each of its texts in several places (`features/editable-field/places`);
  the composition below it does too (`compositions/repeated.composition`,
  `features/composition/repeated`).
- **The composition with texts out of sight** (`nodes/hidden-composition.yml`,
  `/en/hidden-composition`): a text in its second tab and one in its dialog,
  which is closed. The other composition fixtures have no text that is only out
  of sight; the flip composition's link is a block on the card's back.
- **The hydration page** (`nodes/hydration.yml`, `/en/hydration`): the test
  fragments `hydrate_default` (no `hydrate`), `hydrate_never`, `hydrate_idle`
  and, below the fold, `hydrate_visible`
  (`sandbox/frontend/app/components/Paragraph/BlokkliFragment/Hydration`), with
  a text (`never`) and an accordion (`visible`). Each fragment has
  `data-test="hydration-<value>"` with `data-test-mounted` (set in `onMounted`)
  and a button that counts its clicks (`data-test-count`). A fragment's
  `data-test` value is in its code only, so a downloaded script that has it is
  that fragment's.

## Gotchas

- **`if (await x.isVisible()) await x.click()` can hang until the hook's
  timeout:** an element that leaves with a transition is still visible for its
  duration and takes no click, and once it's gone the click waits for another
  one. Decide by the state behind it (`cancelLeftoverDiff` reads
  `ui.isApproving`), or give the click a `timeout`.
- Dropping a block with `addBehaviour` opens its editable, whose overlay
  intercepts pointer input. The text's frame editor has no Escape handler in the
  main document: close it with `saveByClickAway` (an unchanged overlay saves
  nothing). One drag per test sidesteps it.
- Canvas double-click to edit is unreliable (artboard vs screen coords) — use
  `eventBus.emit('editable:open', { fieldName, uuid? })`.
- **A drag started on the event bus follows the real pointer:** the browser
  moves it whenever the layout under it changes, so a drag can end where an
  earlier click left the pointer (the toolbar). `support/dropAreas.ts` puts it
  in the middle first (`startDrag`, `pointerToCenter`); drop with `dropOnArea`.
  For a drop with the real pointer, press the button before `startDrag`, beside
  what can be dragged itself: pressed on an item of a list, it moves that item.
- **Two double clicks on the same text** need more than 400 ms between them: the
  editor counts the click before, also after the text was closed.
- **Drop logic without a canvas drop:**
  `app.dragdrop.getDropHandler('<itemType>')` returns the handler; you can
  `await handler.execute({ items, host, afterUuid, field, bundle })` in
  `withApp` to exercise drop logic (import, summary, mutation) without the
  canvas gesture. Use when the drag _gesture_ belongs to another feature. To
  assert the _decision_ to begin a drag, emit the trigger and read
  `app.selection.isDragging` / `dragItems` (then
  `emitEvent(page, 'dragging:end')`).
- **The artboard's position:** to start a page at a position and zoom, store
  them before the editor loads, with `openEditor`'s `localStorage`:
  `blokkli:artboard:<the node's uuid>desktop` holds
  `{ offset: { x, y }, scale }` (`features/analyze/artboard-position.test.ts`).
  A wheel and a scroll to a block animate: read `ui.artboardOffset` and
  `ui.artboardScale` once they no longer change.
- **Deterministic time:** `setFixedTime(page, instant)` fakes only `Date`
  (rAF/timers keep running). Pair with `openEditor`'s `timezoneId: 'UTC'`.
  **TRAP**: a frozen `Date.now()` stalls the canvas drag (move throttling reads
  it) — pin AFTER any drag. Pick mid-month midday so TZ offsets can't shift
  "today".
- **`BundleSelector` search input swallows Escape** (`@keydown.capture.stop`
  kills it before the keyboard provider). To dismiss in cleanup, click
  `[data-test="artboard-tooltip-close"]` instead.
- Timeouts are tight: `testTimeout: 15s`, `hookTimeout: 30s` (the hooks reset
  sandboxes). If you're tempted to bump them, fix the underlying race — almost
  always the cleanup checklist above. On GitHub (`GITHUB_ACTIONS`) they're 45 s
  and 60 s, with 2 workers instead of 4: its runners are several times slower.
  `expect.poll` gives up after 5 s (vitest's default is 1 s); check the DOM with
  a poll too, not once right after a poll on the data.
- **Responsive-preview iframe sync**: same-origin iframe (`?blokkliPreview`).
  Reach via
  `(await page.locator('[data-test="preview-iframe"]').elementHandle()).contentFrame()`,
  inspect with `frame.evaluate`. No `window.__BLOKKLI__` inside (preview mode);
  blocks identified by `[data-bk-uuid]`. Sync is `postMessage` from editor
  events. **TRAP**: blocks are SSR'd before the iframe hydrates, but the
  postMessage listener only registers on hydration — events emitted right after
  blocks appear can be dropped. Re-emit inside `expect.poll` with a generous
  timeout.
- **A click that times out with `<nuxt-error-overlay> intercepts pointer
  events`:** the dev server shows an error at the bottom right of the window,
  over what is there. Usually a compile error for a file that was deleted while
  the server had it loaded (a throwaway mock): `ddev nuxt restart`. Clicks
  higher up still work, so it looks like a bug of the component.
- Browser pinned by `playwright-core`. If missing:
  `node node_modules/playwright-core/cli.js install chromium chromium-headless-shell`.
  **Do NOT** `bunx playwright install chrome` (purges + needs sudo).

## The `test-cases` feature

`sandbox/frontend/blokkli/features/test-cases/` backs `.test`. The dev server
and the E2E build that GitHub runs the tests against have it, the hosted build
doesn't (`ignore` in `nuxt.config.ts`, as for the hydration tests' fragments).
Its scenarios name the sandbox's fields (`field_lead`, `title.field_title`,
`text.field_text`).

`index.vue` registers the feature + `PluginSidebar` + the
`window.__BLOKKLI__.test` lifecycle (assign on mount, delete on unmount). One
component per scenario under `cases/<Name>/index.vue`; each emits
`register({ ...api })` on mount. Specs must `openSidebar(page, 'test-cases')`
before `.test` is populated. Add a case = new `cases/<Name>/index.vue` + extend
`BlokkliTestApi` in `types.ts`. Don't grow `index.vue`.

## Typechecking

E2E specs span `src/runtime` AND the app's scaffolding (the `.test`
augmentation, the generated types), so they typecheck with the sandbox's
frontend: `test/e2e-drupal/tsconfig.json` references
`sandbox/frontend/.nuxt/tsconfig.app.json`, and
`sandbox/frontend/nuxt.config.ts` includes `../blokkli/features/**/*` and
`../../../test/e2e-drupal/**/*`. Covered by
`bun run typecheck:sandbox-frontend`.
