# The approval of text changes as a panel

**State: the look is settled with a mockup (Jan, 2026-12-31: "that's the way to
go"). This is the plan of the build. Next: the open points below, decided with
Jan; then the Plan agent checks the plan against the code; then the build, in
phases.** From the follow-ups' entry "a new text for a field that the page
doesn't show is approved unseen".

## Why

- **A change that the page doesn't show is approved unseen.** Measured on the
  E2E page "Pager": for the caption of a slider's image that isn't the shown
  one, the approval marks the image's page in the band and names the field. The
  new text is nowhere; "Edit" shows it without the old one.
- **Several changes can't be rejected at once with one reason** (Jan's testing,
  the last week of 2026).
- **The toolbar is one row of 50 px:** no room for either.

## What is settled

The mockup: the Test Cases sidebar's "Approval panel (mockup)"
(`sandbox/frontend/blokkli/features/test-cases/cases/ApprovalPanel/`, its last
take is in the working tree only). It goes in the build's first commit.

- **An overlay over the editor's right edge,** from the top, as wide as the
  right sidebar and the strip of its buttons (those take no input while
  approving). It comes in from the right and keeps the wheel from the page
  (`ScrollBoundary`).
- **A title bar** as high as the toolbar and a shade lighter, with previous, "n
  / m", next and "Cancel". At the bottom the keys' hint and "Apply n of m".
- **A `PanelSection` per block** (and one for the page's own fields): its type
  as the title with "n of m", a line for where it is and "Not shown on the
  page", and "Accept all" and "Reject all" as its actions when it has several
  changes.
- **A row per change:** a square to accept or reject (lime check, red cross),
  the field and its part, the diff in full, dimmed when rejected. The current
  row has the accent colour, and "Edit".
- **The reason** is a field at the rejected change (two rows, Enter is a new
  line; a rejection by a click puts the cursor there). When all of a block's
  changes are rejected and none has a reason of its own, they have one field
  below them. Which of the two is decided when a change is accepted or rejected,
  never while typing. Accepting one again gives the others the shared reason,
  each as its own.
- **The keys,** as today: Tab and the arrows go from change to change, Space and
  Enter accept or reject the current one, E edits. From the keys, a rejection
  leaves the cursor where it is. New: R rejects the current change if need be
  and puts the cursor into its reason; there, Tab goes on and Escape leaves the
  field.

## The build

`DiffApproval`'s props and events stay, so its four users (the agent's
`update_text_fields`, `delegate_text_rewrite` and `auto_translate_paragraphs`,
and the translations' "Auto-translate") change little.

- **`Panel/` takes `Toolbar/`'s place** (the frame, a group, a row). The page's
  rectangles stay `Highlight/` (open point 1).
- **Every change is a row, so the stops go:** `ApprovalStop`, `stopsFromUnits`,
  the anchors' group keys, and `atomicItemIds` with its branch in
  `decideFieldUpdates`. They merged the changes of fields without an element
  into one decision, since the page had one place to click. In their place:
  groups by block, in the page's order (not by where an element is drawn: a
  block out of sight has none).
- **A row's diff** is made from the stored values, as the page's is: the chunk's
  or the field's, all of it as an insertion with `insertionsOnly`, a plain
  field's values escaped, and sanitised like the page's (`sanitizeHtml`,
  `richText`): the texts come from the model.
- **The reasons** stay per change in the result. A block's one reason is written
  to each of its changes when the user applies, so the result and what the model
  is told don't change (a field whose every chunk is rejected for one reason is
  already reported once: `sharedReason`).
- **"Not shown on the page":** nothing with a box shows the field. Its element
  is missing or has none (an inactive tab, a closed dialog), or its block is one
  that a field in proxy mode doesn't show.
- **The layout:** a z-index name above the toolbar, a transition of its own, and
  the right sidebar's column is kept while approving, also when no sidebar is
  open ("Auto-translate").
- **The rewrite's notices** (fields cut off, failed, unused) are in the agent's
  panel today, which the approval covers: a slot of `DiffApproval` (open point
  5).
- **Texts:** the new ones in de, fr, it and gsw_CH.
- **Tests:** 34 E2E specs use the approval. "Apply", "Cancel", "Edit", the
  reason and the page's rectangles keep their hooks; `diff-approval-toolbar`
  becomes `diff-approval-panel`, and rows and groups get hooks of their own.
  Written anew: the specs of the grouping, the keys and the navigation, and
  `rewrite-not-shown` (the caption's row has the old and the new text). Unit
  specs first: the groups, the rule of the one reason, the reasons at apply,
  `decideFieldUpdates` without the atomic items.
- **No check with the model:** nothing that it reads changes.

## Open points

1. **The page's rectangles and pills.**
   - _As today where a change has an element_ (recommended): its rectangle, and
     on the current one the pill to accept or reject and "Edit". A click makes
     its row the current one and scrolls the list to it. A change without an
     element marks its block while it's current, without a pill.
   - _Rectangles only:_ the decisions are the panel's alone.
2. **Showing a change that isn't shown,** when its row becomes current: the
   slider shows that image (`pager.show`, and the diff is then drawn in the
   caption; measured), a composition's tab or slide the text.
   - _After this build, as an entry of its own_ (recommended): the list closes
     the problem, and the approval's previews are resolved once when it opens,
     which this needs changed.
   - _In this build,_ as a last phase, for fields in proxy mode.
3. **A small screen** (below `md`, where a sidebar lies over the page): the
   panel over the whole window (recommended: the list has every change, nothing
   else to build), or a sheet over the lower half that leaves the page in view.
4. **What a group and a row are called.** Recommended:
   - a group: the block's type; for a block inside another, also where ("Image 2
     of 3 in Gallery");
   - a chunk's row: what it is and which one of its kind in the text ("Paragraph
     2", "List item 3", "Heading 1"), in place of today's `<p> 2`.
5. **The rewrite's notices:** above the first group (recommended), or below the
   title bar, where they stay in view.

## Phases

1. **The panel replaces the toolbar:** all of "What is settled" and "The build".
   Unit specs first and seen failing, `bun run verify`, the full E2E run. One
   commit, with the mockup gone and the `e2e-testing` skill's hooks.
2. **What the open points add** (a small screen's form, showing what isn't
   shown), if decided for this build: a commit each.
