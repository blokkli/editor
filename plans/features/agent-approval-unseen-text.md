# A new text for a field that the page doesn't show is approved unseen

**State: measured and proposed on 2026-12-31; then Jan's idea of a panel in
place of the toolbar ("A panel in place of the sidebar", below). Its look is
being settled with a mockup in the editor. Nothing decided, nothing built.**
From the follow-ups; Jan picked it as the next entry.

## The problem

A field in proxy mode shows one of its blocks while the page is edited (a
slider's image, a story's section). A new text for another block of the field
has no element to be drawn in.

Measured on the E2E page "Pager", with new captions for the slider's three
images (a throwaway spec on the mock, no request to the model):

- **The shown image:** the diff in its caption, as everywhere.
- **The other two:** a rectangle on the image's page in the band (130 × 90 px),
  and the toolbar says "Caption · Image", "Accept" and "Edit". The new text is
  nowhere. "Edit" opens the field's editor with the new text, without the old.

By the code, not measured: a block inside a block out of sight (a paragraph of a
story's other section) has no page in the band either. All such texts of a page
share one stop, drawn around the whole page.

## A panel in place of the sidebar (Jan, 2026-12-31)

"The horizontal toolbar might not be a good fit to handle this. […] if it was
vertical, then it could also display a list of all changes. The user could click
on it, scroll to it and accept/decline it there as well." With the first
proposal below, the user "would have to either use Tab or the arrow buttons in
the toolbar to stumble upon the currently hidden diff". And: "During approval,
the sidebar is of no use anyway. So the editor could render the diff toolbar
(which would become more like a panel) in place of the sidebar (but without
unmounting it […])". "That's just an idea, not an instruction to build".

What the code has for it:

- **The right sidebar is one element of the layout's grid**
  (`.bk-sidebar-right-wrapper`, with two slots for a split sidebar). A third
  child that is shown while approving, with the two slots hidden, unmounts
  nothing. Below `md` the sidebar lies over the page, so the panel needs another
  form there: today's bar at the bottom, or a sheet.
- **The toolbar is only the approval's chrome.** The stops, the decisions, the
  previews and the highlights are apart from it (`types.ts`,
  `useApprovalOverrides`, `Highlight/`), and the toolbar and the highlights'
  pills write one state already. A panel replaces `Toolbar/` and reads the same.
- **Four users:** three tools of the agent, and the translations' "Auto-
  translate", which can run with no sidebar open. The panel then opens the
  sidebar's area, and the page gets narrower.
- **In the agent's panel, a waiting approval is only its tool's row:** nothing
  is lost under the approval's panel. The rewrite's notices (fields left out,
  cut off) have to move into it.
- **About twelve E2E specs** use the toolbar's hooks (`diff-approval-toolbar`,
  `-apply`, `-cancel`, `-edit`, `-reason`): the panel keeps the names.

What it changes of the problem:

- **The list shows every change as text,** so nothing is approved unseen,
  whatever hides it. The list alone closes this entry, without machinery in the
  page.
- **Showing the place becomes a convenience,** per kind of hiding, and can come
  later where it is cheap: a field in proxy mode (way A below, `pager.show`,
  measured), a composition's tab or slide (its mechanics' reveal, for a text's
  element). A dialog and a field that nothing renders stay in the list only,
  marked as not shown on the page.
- **Room for what is cramped today:** the reason of a rejection, the notices,
  and all changes at a glance.

### The mockup

In the editor, not the styleguide, whose width is limited (Jan): the Test Cases
sidebar's button "Approval panel (mockup)"
(`sandbox/frontend/blokkli/features/test-cases/cases/ApprovalPanel/`). Made-up
changes, nothing of the page changes. It goes when the look is settled. Git has
its first two takes only: a throwaway mockup isn't committed (Jan).

Jan so far (2026-12-31):

- **A panel on the right works.** As an overlay over the editor's right edge,
  from the top: the toolbars there are visible but inactive, "so they basically
  just waste space". As wide as the right sidebar and the strip of its buttons.
  It comes in from the right.
- **"Real" boxes,** to see what belongs together. To try: the panel section
  components.
- **Several changes rejected at once with one reason** (from this week's
  testing), "e.g. grouped by paragraph". Before the panel he had ruled out a
  "reject all" with a field of its own.
- **The panel keeps the wheel from the page,** as a sidebar does
  (`ScrollBoundary`).
- **The reason is per change, shown at the change.** "Unless all are rejected,
  then there'd be a single input."
- The third take's "styling/layout works extremely good", and the reason as
  built in the fourth "works really well".
- **Previous and next and the keys' hint were missing.** The keys "should work
  the same as before (tab and arrow keys etc intercepted to navigate the diff)".

The fifth take:

- A title bar as high as the toolbar and a shade lighter (in the toolbar's own
  colour it "bleeds" into it, Jan), with previous, "n / m", next and "Cancel";
  the groups on grey; the keys' hint and "Apply n of m" at the bottom.
- **A `PanelSection` per block** (and one for the page's own fields): its type
  as the title with "n of m", a line for where it is and "Not shown on the
  page", its changes as rows, and "Accept all" and "Reject all" as the section's
  actions when it has several.
- **A row per change:** a square to accept or reject (lime check, red cross: the
  page's colours), the field and its part, the diff in full, dimmed when
  rejected. The current row has the accent colour, and "Edit".
- **The reason** is a field at the rejected change: two rows tall, Enter is a
  new line, and a rejection by a click puts the cursor there. When all of a
  block's changes are rejected and none has a reason of its own, they have one
  field below them. Which of the two is decided when a change is accepted or
  rejected, never while typing. Accepting one of them again gives the others the
  shared reason, each as its own.

- **The keys,** as today: Tab and the arrows go from change to change, Space and
  Enter accept or reject the current one. From the keys, a rejection leaves the
  cursor where it is, so that the same key takes it back. New: R rejects the
  current change if need be and puts the cursor into its reason; there, Tab goes
  on to the next change and Escape leaves the field.

Not in it yet: the same reason across blocks, the rewrite's notices, "Edit" (the
button and E do nothing), a small screen, and what the page's own pills still
do.

For the build: the overlay needs a z-index name above the toolbar and a
transition of its own, and the layout has to keep the sidebar's column when no
sidebar is open (the mockup has a spacer for it).

## The first proposal: the ways

- **A, the approval shows the block.** When the user steps to a stop whose block
  is out of sight, its field shows that block, as selecting it does
  (`pager.show`), and the diff is drawn in the field's element. Measured: once
  the slider shows the second image, its caption has an element (736 × 23 px).
- **B, the toolbar shows the old and the new text** of a stop without an
  element. It covers every unseen text, but out of its place, and it is new
  interface: the toolbar is one row of 50 px, and a text of several paragraphs
  doesn't fit one.
- **C, leave it:** "Edit" shows the new text.

## Recommended then: A

The text is judged where it stands, with the same diff as every other stop, and
nothing new to learn. While a block isn't shown, its page in the band keeps its
mark, so the band says which images have a change.

## Open points

1. **How a block out of sight is decided.**
   - _One stop per block, as today:_ its changed fields are accepted or rejected
     together, also once it is shown. Recommended. A caption is one field, so
     nothing differs there; a story's section with a title and a long text is
     one decision.
   - _A stop per field and per paragraph once it's shown,_ as for a block that
     the page shows: the count of stops then changes while the user steps ("2 /
     3" becomes "2 / 5"), and shrinks again when the slider moves on.
2. **What the field shows after the approval:** the block of the last stop
   looked at (recommended: nothing to build, and it has the text that was just
   decided), or the one it showed before.
3. **What stays unseen with A:** a field that nothing renders, and a
   composition's text in an inactive tab or a closed dialog (neither measured).
   Recommended: a line in the list. B would cover them, after a mockup in the
   styleguide.
4. **While a delegated rewrite streams,** before its approval, a block out of
   sight shows nothing. Recommended: leave.
5. **No check with the model:** nothing that the model reads changes.

## What it takes

- **The approval's overrides and anchors are resolved once, when it opens**
  (`useApprovalOverrides`). They have to follow what a field shows. Measured:
  with the approval open, showing the second image moves the first image's and
  the second's highlights to the page's corner, and the first diff is gone.
- **A stop per block without an element,** in place of one for all of them.
- **Stepping to a stop shows its block first,** the first stop too
  (`DiffApproval/index.vue`).
- **Specs:** the grouping (unit), and E2E on the page "Pager" and on the story:
  a step shows the image with its diff, the next one puts the mark back on the
  band's page, a rejection restores the caption, the accepted texts are stored,
  and a paragraph inside a section out of sight gets its own stop.
- After the decision, the Plan agent checks the plan against the code, then the
  build.
