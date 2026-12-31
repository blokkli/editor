# A new text for a field that the page doesn't show is approved unseen

**State: measured and proposed on 2026-12-31. To decide with Jan.** From the
follow-ups; Jan picked it as the next entry.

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

## The ways

- **A, the approval shows the block.** When the user steps to a stop whose block
  is out of sight, its field shows that block, as selecting it does
  (`pager.show`), and the diff is drawn in the field's element. Measured: once
  the slider shows the second image, its caption has an element (736 × 23 px).
- **B, the toolbar shows the old and the new text** of a stop without an
  element. It covers every unseen text, but out of its place, and it is new
  interface: the toolbar is one row of 50 px, and a text of several paragraphs
  doesn't fit one.
- **C, leave it:** "Edit" shows the new text.

## Recommended: A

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
