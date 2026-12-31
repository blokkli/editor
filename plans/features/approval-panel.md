# The approval of text changes as a panel

**State: decided and being built (Jan, 2026-12-31). The look was settled with a
mockup, the five open points decided as recommended, and the plan checked
against the code by a Plan agent (its findings are worked in, marked
"checked").** From the follow-ups' entry "a new text for a field that the page
doesn't show is approved unseen". This file goes with the build's commit.

## Context

The approval of text changes (`src/runtime/editor/components/DiffApproval/`) is
a toolbar of one row at the bottom of the page plus rectangles and pills on the
page. Three problems with it:

- A change that the page doesn't show is approved unseen (measured on the E2E
  page "Pager": the caption of a slider's image that isn't the shown one is only
  a rectangle on the image's page in the band).
- Several changes can't be rejected at once with one reason (Jan's testing).
- The toolbar has no room for either.

The answer, settled with a mockup (Jan, 2026-12-31: "that's the way to go"): a
panel over the editor's right edge with a list of every change, grouped by
block. This plan replaces the toolbar with it, for all four users of
`DiffApproval`.

Decided by Jan (all as recommended):

1. The page keeps its rectangles and pills where a change has an element. A
   click on one makes its row current and scrolls the list to it. A change
   without an element marks its block while current, without a pill.
2. Showing a change that isn't shown (the slider moving to that image) is an
   entry of its own, after this build.
3. Below `md` the panel covers the whole window.
4. A group is called by the block's type, plus where it is for a block inside
   another ("Image 2 of 3 in Gallery"). A chunk's row says what it is and which
   of its kind ("Paragraph 2", "List item 3").
5. The rewrite's notices stand above the first group.

The mockup to build from: the Test Cases sidebar's "Approval panel (mockup)"
(`sandbox/frontend/blokkli/features/test-cases/cases/ApprovalPanel/`; its last
take is in the laptop's working tree only, and it goes with the build). Its
markup and classes are the settled look.

## What is built

### The model

- **Every unit is a row** (`DiffApproval/types.ts`). Remove `ApprovalStop`,
  `stopsFromUnits`, `stopKeys`, `stopItemIds` and
  `DiffApplyPayload.atomicItemIds`. Nothing outside the approval, the three
  agent components and the specs uses them (checked).
- **`groupsFromUnits(units, order)`**, pure, spec in `types.spec.ts`: one group
  per `item.uuid`, the host entity's first, then in the page's order. A uuid
  that the order doesn't know keeps a group, at the end (its units are applied
  like any other: checked).
- **The order** comes from the state, not from drawn positions: the walk of
  `state.mutatedFields` from the host, as
  `src/modules/agent/runtime/app/tools/get_all_page_content/index.ts:160-199`
  does it. Inside a group: fields with a box by drawn position, the rest in
  input order (`diff-approval-navigation.test.ts` expects the title before the
  lead whatever the input order).
- **`reasons.ts`**, new, pure, with `reasons.spec.ts`: the rule Jan approved.
  State stays keyed by unit key (`selected`, `reasons`), plus per group a shared
  reason and whether the group has one field for all.
  - One field for all: several units, all rejected, none with a reason of its
    own. Decided when a unit is accepted or rejected (also by "Accept all",
    "Reject all" and after a manual edit), never while typing.
  - Accepting one unit of such a group gives the shared reason to the units
    still rejected and clears it.
  - `reasonsForApply()` writes the shared reason to each of the group's unit
    keys: the payload's `reasons` keeps its shape.
- **A chunk's name:** its kind (p, li, blockquote; h1–h6 are one kind,
  "Heading") and its place among the field's chunks of that kind
  (`flattenSegments`, unchanged ones counted); any other tag as today
  (`<tag> n`). The counting is pure with a spec; the names are `$t()` calls with
  literals, one per name (the texts gate reads literals).
- **`fieldDiffApproval.ts`:** drop the `atomicItemIds` parameter and branch of
  `decideFieldUpdates` and `applyFieldDiffs`; the three agent components stop
  passing it. `sharedReason` stays. A reason can now have line breaks (two
  rows): `rejectedFieldLines` and `rejectedSegmentLine` put it on one line, with
  a spec.

### Shown or not (checked: the first rule was wrong)

A helper for the walk above, returning for each block whether the page shows it
and, if not, the outermost block that isn't shown (it has a page in a field's
band): `dom.getRegisteredField(entity, field)?.isPager`,
`pager.getShown(fieldKey, uuids)`, and nothing is shown while `ui.isProxyMode`
(the Structure view).

A unit is shown when

- its field has an element of its own with a box (`getClientRects().length`): an
  inactive tab, a closed dialog and a block out of sight have none; or
- a prop shows the field, its block's registered element has a box and the walk
  says the block is shown.

For that, `useEditableFieldOverride` says which of its three ways it took
(element, prop, none), and `useApprovalOverrides` gives the field's own element
(never a fallback), "shown", and what a row's diff needs (`rawOriginalValue`,
`fieldType`); `anchorGroupKey` goes. **An element without a box counts as none**
for the rectangle, the scroll, the marker and the manual edit's anchor.

A group says "Not shown on the page" when none of its units is shown, else the
row does.

### The owner (`DiffApproval/index.vue`)

Props and events unchanged (`items`, `showReason`, `insertionsOnly`, `editable`;
`apply`, `cancel`), plus a `notices` slot.

- The current unit by key. After a manual edit a field's chunk rows become one
  row: the current key is pointed at it (today the index is clamped and
  re-pointed by item).
- **Apply:** guarded against a second click; the panel leaves (the transition's
  leave) and the rectangles go, then `overrides.commitAll()` and
  `emit('apply', { selected, reasons: reasonsForApply(), edited })`. The users
  keep the component mounted while they save, so the agent's panel is free again
  meanwhile (`features/agent/stop.test.ts` stops there). **Cancel** emits at
  once: the users unmount in the same tick, no leave.
- **While a manual edit is open** the panel is dimmed and inert, and previous,
  next, toggle, edit and apply do nothing (today the toolbar unmounts, with its
  shortcuts).
- **Keys** through `onBlokkliEvent('keyPressed')`: Tab/↓ next, Shift+Tab/↑
  previous, Space/Enter toggle without moving the cursor (a Space that moved it
  into a field would leave the editor's keys dead), E edit, R reject if needed
  and focus the reason. E and R compare lower-cased, not with Ctrl or Meta, and
  prevent the default. ←/→ through the title bar's `ShortcutIndicator`s. Nothing
  else listens to these while approving (checked).
- **Focus:** when the approval opens, what is focused outside the panel is
  blurred (the agent's input would take the keys, unseen). The panel's and the
  page's buttons take no focus on a click (`@mousedown.prevent`,
  `tabindex="-1"`; precedent `components/Form/Search/index.vue:103`). A click on
  a row blurs a reason field that isn't its own.
- **Reaching a row** (scroll it into view, focus its reason): a data attribute
  on the row and a query from the panel's root, as the mockup does; no
  `defineExpose`, no watcher.
- **The scroll on the page** never moves a slider (decision 2): `scrollIntoView`
  with a uuid that has no registered element calls `pager.show()`, so the target
  of a block out of sight is its outermost block that isn't shown (the band's
  page). The first scroll waits for the viewport's resize when the sidebar's
  column opens with the approval.

### The panel (`DiffApproval/Panel/`, replaces `Toolbar/`)

From the mockup, with `$t()` texts and the hooks below:

- `Panel/index.vue`: `Teleport` to `ui.mainLayoutElement`,
  `BlokkliTransition name="approval-panel"`, `ScrollBoundary` as the root
  (`fixed top-0 right-0 h-full`, full width below `md`, else the sidebar's width
  plus the 50 px of its buttons' strip, which has no variable: a comment names
  `EditProvider.vue`'s grid; `z-approval-panel`, `shadow-xl-left`). Title bar
  (`h-(--bk-toolbar-height)`, `bg-mono-800`, `z-10` for its tooltips, as
  `Panel/Section` has a local one) with `bk-toolbar-button` previous/next,
  `Tooltip`, `ShortcutIndicator`, "n / m" (units), "Cancel". List: the help
  line, the `notices` slot, the groups. Footer: the key caps
  (`ShortcutIndicator view-only`) and "Apply".
- **The counter between previous and next keeps its width** (Jan): as wide as
  two numbers of two digits ("88 / 88"), centred, with `tabular-nums` (as the
  toolbar's counter and `FieldPager` have it), so the buttons don't move when
  the first number changes. A `min-w-[…]` in `ch`, measured against the built
  text size; with three digits it grows once, with the total.
- `Panel/Group/index.vue`: `PanelSection` (title, `#post-title` "n of m", the
  line for where it is and "Not shown on the page", the rows, the shared reason,
  `PanelAction` "Accept all"/"Reject all" in `#actions` when it has several
  units).
- `Panel/Group/Row/index.vue`: `bk-panel-item` with the cover button, the
  square, the name, "Edit" on the current one, the diff and its reason.
- `Panel/Reason/index.vue`: `FlexTextarea` (two rows) with Tab/Shift+Tab (leave
  and go on) and Escape (leave): for the row and the group.
- **A row's diff** is built as `components/DiffViewer/DiffValue.vue` builds its
  own (a plain field's values escaped, `computeDiff` or one `<ins>` with
  `insertionsOnly`, `sanitizeHtml(html, 'richText')`, `v-html` with the lint
  comment), with the mockup's look (`bk-inline-diff`, and `bk-rich-content` for
  a text's blocks): a variant of `DiffValue` rather than a copy. A chunk's
  before and after are its inner HTML; a table or `pre` chunk keeps its own tags
  (spec a table chunk). A change of attributes only has no mark: its row says so
  in words.
- `showReason` off: no reason fields and no R. `editable` off: no "Edit", no E.

### The page (`Highlight/`)

- Rectangles per unit with an element of its own, pill and "Edit" on the current
  one. A chunk's element is looked up in the field's own element only: the
  stop's kind kept the lookup off a block or the page's root, where another
  field's chunk of the same id would match (checked).
- The marker of the current unit without an element: an element of its own
  (`diff-approval-marker`), painted first and taking no clicks, measured again
  after a toggle and each second (a prop's preview reflows the block). Its
  anchor is resolved like the scroll's target: the band's page of a block out of
  sight, else the nearest block with a box, else the provider's root.

### The layout

- `src/build/tailwindConfig.ts`: z-index key `approval-panel`, right after
  `toolbar` (above sidebar, tabs and toolbar; below the manual edit's overlay,
  detached sidebars, dialogs and messages: checked).
- `components/Transition/index.vue` and `css/partials/transitions.css`:
  `approval-panel` (300 ms, `ease-swing`, `translateX(100%)`).
- `components/Toolbar/index.vue`: the right sidebar's wrapper is also shown
  while approving, so its column is kept when no sidebar is open; the sidebar
  below stays mounted.

### The users and the labels

- `delegate_text_rewrite/Component.vue`: its three `NoticeBubble`s go into
  `DiffApproval`'s `notices` slot (they only ever show with the approval:
  checked). Hooks unchanged.
- `update_text_fields`, `auto_translate_paragraphs`,
  `features/translations/AutoTranslate`: the payload's type only.
- A block's and the page's label: `getBlockLabel` and `hostLabel` of
  `features/breadcrumbs/index.vue:94-115` become a helper that both use (a
  fragment's and a library item's own label included). "n of m in <parent>" from
  `state.getFieldListForBlock` and the parent's label.

### Texts

New keys named like the existing ones (`aiAgentApproval*`), with de, fr, it and
gsw_CH (the `translations` skill: Sie, Swiss spelling, the file's terms): the
title, the help line, "Accept all", "Reject all", "Not shown on the page",
"@accepted of @total", the shared reason's placeholder, the chunks' names, the
hints' labels, where a nested block is, "only the formatting changed", and the
`aria-label`s and `title`s of the row's buttons. A changed English text gets a
new key (an old key keeps its translations). No `@count` without a text for 1.

### Removed

`DiffApproval/Toolbar/`, the mockup (`test-cases/cases/ApprovalPanel/` and its
line in `test-cases/index.vue`); comments on merged stops in the test driver.

## Tests

Unit specs first, seen failing: `types.spec.ts` (groups, a uuid the order
doesn't know; the stops' cases go), `reasons.spec.ts`, the chunk counting, the
shown-walk, `fieldDiffApproval.spec.ts` (no atomic items; a reason with a line
break).

E2E (`test/e2e-drupal/`, 33 specs use the approval):

- Hooks kept: `diff-approval-apply`, `-cancel`, `-edit`, `-reason` (now one per
  rejected row: locators scoped to a row), `-highlight-item`
  (`data-test-active`, `-selected`, `-kind`, `-segment-id`), `-highlight-edit`.
  `diff-approval-toolbar` becomes `diff-approval-panel`. New:
  `diff-approval-group` (`data-test-uuid`), `-row` (`data-test-key`, `-active`,
  `-selected`, `-kind`, `-shown`), `-toggle`, `-accept-all`, `-reject-all`,
  `-shared-reason`, `-prev`, `-next`, `-marker`.
- `support/diff.ts`: the helpers follow; new ones for a row.
- Rewritten: `diff-approval-grouping` (a field without an element is a row of
  its own, its block is marked, it can be partly accepted), `-keyboard`,
  `-navigation`. Adjusted: `-chunks`, `-edit`, `-texts`, `-restore`,
  `features/agent/rewrite-rejected` (both chunks rejected: the group's one
  field), `features/translations/auto-translate` (no group kind, no fallback
  rectangles; its first rectangle lies left of the panel), `features/agent/stop`
  (the stop after "Apply"), and whatever reads `diff-approval-toolbar`.
- New cases: the reason at a row and the one for all, and that the tool's result
  has the reason at each change; "Reject all"; R; Space, Space, Tab; Tab and
  Escape in a reason; a click on a rectangle makes its row current; a second
  click on "Apply" does nothing; a narrow window.
- `features/agent/rewrite-not-shown`: the captions' rows have the old and the
  new text and are marked as not shown; the shown image stays the shown one;
  accepted, the captions are stored.
- `rewrite-unfinished`, `rewrite-unused`: the notices are in the panel.

## Order of work

1. `plans/features/approval-panel.md`: Jan's five decisions and what the check
   changed; `plans/features/agent-follow-ups.md`: the entry for decision 2 (with
   the known gap that a box isn't being seen: a composition's other slide, a
   clamped text) and the line that names the grouping test. `docs(plans)`
   commit.
2. The pure parts with their specs.
3. Overrides and the shown-walk, owner, panel, highlight, layout, users, labels;
   texts (`bun run texts`, then `update` per language); `bun run styles:build`.
4. E2E helpers and specs; the mockup removed; the `e2e-testing` skill's hooks
   and helper names.
5. One local commit for the build, with the closed entry removed from the list.
   No push.

## Verification

- `bun run verify` (all gates; on a failure read
  `tmp/verify-output/<timestamp>.txt`).
- `ddev nuxt restart` (new z-index and transition names, deleted modules), then
  `bun run verify -- e2e-drupal` in full.
- No check with the model. What it is told changes in two small ways: a text
  without an element is now decided chunk by chunk, as every other text is, and
  a reason of several lines is put on one.
- For Jan to look at: the Test Cases sidebar's "Diff approval" and "Chunk
  approval" buttons, and a rewrite in the agent on `/en/pager`.

## Known and left as it is

- A toast lies over the panel's footer for its six seconds, as over the toolbar
  today.
- Escape outside a reason field unselects, as today.
