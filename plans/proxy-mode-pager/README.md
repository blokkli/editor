# Proxy mode as a pager: follow-ups

A field in proxy mode renders as a pager while editing: a dark band of pages
above the field, and below it the shown block as a real block. With
`proxy-mode="slot"`, the project's slot renders the shown block in its own
layout instead. Both are built (`54af9ea5d`, `8902353e7`, `f4ff66205`); the
commit messages and `docs/define-blokkli/proxy-mode.md` describe them. This file
keeps what was left open.

## Where it stands

- **Components:** `PagerList` (the wrapper: band, then the shown block or the
  slot), `FieldPager` (the band, without state), `PagerList/BlockPage` (a page
  that is its block's element), `PagerList/ShownPage` (the shown block's page, a
  stand-in), `PagerList/SlotItem` (the editor's part of a `<BlokkliItem>` in an
  opted-in slot).
- **Which block a field shows:** the `pager` provider
  (`src/runtime/editor/providers/pager.ts`). It follows the selection, except
  while dragging, and isn't stored across reloads.
- **Where a block is:** the DOM provider answers by question (`getPointerAreas`,
  `getRectInField`, `getDragImageElement`, `getBlockOrder`), so the features
  don't know about pagers. Only the add buttons (`field.isPager`) and the
  `pager` provider do.
- **Adding:** the shown block's tabs, left and right, and the band's button
  after the last page, whatever is selected. The band leaves room for it
  (`dom.registerAddArea`: the room after the pages, or the empty list of pages)
  and the add buttons draw it there, as an empty field's area and knob. It's
  only there when a block can be added (`getFieldAddBundles`).
- **A page** shows the index, the type's icon and its name
  (`FieldPagerItem = { uuid, bundle, isMuted }`). Pages are 120 × 80 and shrink
  to 72 × 48 (`PAGE_MIN_WIDTH`). The band renders as many as fit at 72px; the
  others are cut off, not rendered.
- **Fixtures:** the sandbox's gallery (slider display) and story (split, images
  and tabs layouts). E2E: `test/e2e-drupal/features/pager/`.

## Follow-ups

### Dots instead of cut-off pages

Pages that don't fit at 72 × 48 are cut off, with no marker (the user,
2026-11-08: a "+12" adds complexity the dots should remove). The band never
scrolls sideways: with 30 blocks, scrolling through thumbnails is no better.

- **What cut off costs today:** a block whose page is cut off has no page in the
  band unless it's shown. No outline, hover, drag, drop slot or comment marker;
  Tab skips it and the CSV export puts it last. Navigation still reaches it (the
  scroll shows it and waits). If it's the shown block, no page is marked; the
  count says which one it is. The band's add button adds past it. The checks and
  the agent's read have it (below, "Accepted limits"), but a finding's highlight
  has no page to be drawn on.
- **Hit targets:** if dots stand in for blocks as pages do, each one is a hit
  target, and every block's rectangle is at least 24 × 24 (`MIN_RECT_SIZE`,
  `helpers/geometry`). 30 dots need about 720px plus the label, which a narrow
  column doesn't have.
- **Two directions:**
  - a window of dots around the shown one, smaller toward the edges (as
    Instagram does);
  - dots as an indicator only, with previous and next buttons.
- **Open:** whether dots are registered stand-ins at all, or the blocks have no
  element in dots mode. To try in the styleguide (`example-proxy-mode`, "Many
  slides").

### The block's real component as its page (`isThumbnail`)

A page shows the type's icon and name. The next step is the real component with
its props, options and nested blocks. No `thumbnail.vue`: a separate file would
be a dead end once pages render the real component.

- **What exists:**
  - The library, template and fragment dialogs render real blocks small:
    `BlockPreviewItem` renders `<BlokkliItem>` in `ScaleToFit`, outside the edit
    state, at the block's `editor.previewWidth`. A block opts out with
    `editor.noPreview`.
  - The prototype's `Thumbnail/` (a 1200 × 800 canvas scaled to its page with
    `onElementResize`) is in `6a0d2f510`.
- **New:** `isThumbnail`, returned by `defineBlokkli`, so a component can skip
  side effects or expensive data fetching. Nothing tells a component today that
  it renders as a preview, not even in those dialogs, so it would cover them
  too.
- **Costs:**
  - Real components (images, data fetching) render in the band, up to about 8 at
    once.
  - Some blocks look wrong at 3:2: a short title is a strip, a tall block is cut
    off.
  - The shown block renders twice.
  - The page's text is what search finds for a block that isn't shown (today the
    type's name), so it gets better, but it's the thumbnail's text. The band
    carries `bk-skip-analyze` and `aria-hidden`; keep both.

### The responsive preview shows the shown block

The preview renders the slot, as the site does, and looks blocks up by
`data-bk-uuid` (`PreviewProvider.vue`), which the slot's children only have in
an opted-in slot while editing. Showing the shown block there would need the
shown index on the site: `shownIndex` is `null` outside the editor.

### A `<BlokkliItem>` in each place

An opted-in slot wraps the shown block's markup in one `<BlokkliItem>` around
all its places. In svv's tabs layout, and the sandbox's (`Story/Tabs.vue`), the
list of titles holds every section's title, so only the content column is the
block; pressing a title selects the story.

- **The idea:** a `<BlokkliItem>` in each place. The first is the block's
  element, the others count as the block, as the shown page does
  (`dom.registerStandIn`).
- **Places would better be named** than taken in document order, as dnd-kit
  names a draggable's activator.
- A second `<BlokkliItem>` for the shown block would then be a second place,
  instead of a warning in development (`SlotItem`).

### A sandbox slider with nested slides

Once the playground goes: a real slider whose slides take a title, a text and an
image.

- Nesting is checked by hand in the playground's slider today (slides take
  `two_columns`, `grid`, `card` and `image`) and unit-tested (`pager.spec.ts`,
  `blockOrder/index.spec.ts`). The story's accordion covers a field nested in
  the shown block, not a pager inside a slide.
- It would test nesting end to end, let visitors try it, and give the dots real
  content.

## Accepted limits

Not planned; listed so they aren't rediscovered.

- **Blocks that aren't shown** are rendered out of sight since 2026-12-28, by
  the editor or by an opted-in slot (`data-bk-not-shown`,
  `docs/define-blokkli/proxy-mode.md`): the checks and the agent's read have
  them. axe doesn't test what is hidden
  (`plans/features/axe-hidden-content.md`), and their anchors and what search
  finds of them weren't looked at again.
- **Swapping the shown block** re-runs analyze and recomputes the add buttons.
- **In an opted-in slot:**
  - places outside the shown block's `<BlokkliItem>` are decoration: pressing
    them selects the block holding the field;
  - the slot's first node must be an element or a component with one root; a
    warning says so otherwise. Nothing teleported out of it counts as the block;
  - a slider that renders every slide shows them all, but only the shown one is
    a block;
  - children that aren't shown read their nested fields from the edit state,
    when the slot renders them;
  - `editTitle` and analysis read the scene's markup, not the type's component.

## Outside this repository

- **svv's story** (`frontend/app/components/Paragraph/Story/`, on
  2.0.0-alpha.64), where the feedback came from, can opt in with
  `proxy-mode="slot"` and drop its own pager: the selection watcher
  (`useBlokkli(true)`), `EditOverview`, `EditEmpty` and the `story-add` feature.
  An accordion section renders `<BlokkliField name="field_content">` in its
  `<BlokkliItem>` while editing. "Rendering the Shown Block Yourself" in the
  proxy mode docs has the pattern.

## Found on the way

- `ui:update-rects` is declared (`events/index.ts`) and only the directive
  provider listens to it (`providers/directive.ts`); nothing emits it.
  `PagerList` calls `dom.updateVisibleRects()` instead when the shown block
  resizes.
