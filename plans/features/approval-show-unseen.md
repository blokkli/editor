# The approval shows a change that the page doesn't show

**State: proposed on 2027-01-01, for Jan to decide.** From the follow-ups: the
approval's panel lists such a change with its old and new text and says "Not
shown on the page", and the page only marks what stands for it. Jan set the
showing aside as an entry of its own when the panel was built (2026-12-31).

## Today

A row says "Not shown on the page" for one of four reasons
(`useApprovalOverrides`, `isShown`):

1. **A slider shows another block** (a field in proxy mode: the gallery's
   slider, the story). The block renders out of sight, as on the site
   (`PagerList/Others`), and nothing in it is registered. Its page in the band
   is marked.
2. **The text's element has no box:** a composition's inactive tab, its other
   slide or step, its closed dialog or popover. The element is in the document,
   and the preview is already written into it. The composition is marked.
3. **The Structure view:** nothing is shown.
4. **Nothing renders the field.**

Going to a change scrolls to what stands for it and moves nothing else.

The previews are resolved once, when the approval opens: per field how it is
previewed, its elements and the values to put back (`useEditableFieldOverride`).
When a slider shows another block, the shown block's component is unmounted and
the other one's mounted. The approval then writes into elements that are gone
(measured when the panel was built: the rectangles of the block's other fields
lay at the page's corner), and has no element for the fields that are now drawn.

## Proposal

Going to a change shows it first, then scrolls to it.

- **A slider** (reason 1): `pager.show(uuid)`, waiting for the block's element
  as navigation does (`whenRendered` in the artboard's renderer: its
  registration, a second at most). The previews of the blocks that come into
  sight or go out of it are taken back before, and resolved and applied again
  after. Which blocks: the ones whose place differs between the page's walk
  before and after (`walkPage`). The others keep their previews, so the page
  doesn't flash.
- **A composition** (reason 2): a new editor event `reveal` with the text's
  element. The composition's renderer gives it to its mechanics as it gives them
  a selected block's element (`onReveal`, `onSelection`): the tab, slide or step
  shows, the dialog or popover opens. Nothing is resolved again: the element
  stays, it only gets a box.
- **Reasons 3 and 4** stay "Not shown on the page".

The list follows: the row loses its note, and the rows of what went out of sight
get it. The list's order stays as it was when the approval opened.

## For Jan to decide

1. **When a change is shown.**
   - **A (recommended):** whenever it becomes the current one: Tab and the
     arrows, a click on its row, and the first change when the approval opens.
     Going to a change already scrolls the page to it; this is the same step for
     a change that is hidden. Tab through a gallery's ten captions then flips
     its slider ten times.
   - B: a button "Show on the page" on a row that isn't shown. The page stays
     still until asked, and a hidden change is approved unseen unless the user
     presses it for each.
2. **What is built.**
   - **Sliders and compositions (recommended).** The composition's part is the
     event and a listener: its mechanics already show a selected block.
   - Sliders only. Compositions aren't released.
3. **After the approval.** Recommended: a slider stays where the approval left
   it, as after navigation, so "Apply" leaves the changed text in view. A
   composition follows the selection again: a dialog that the approval opened
   closes.

## Build

- `useEditableFieldOverride`: a form that takes the editor's app, since a
  field's override is created again after the approval's setup.
- `useApprovalOverrides`: the overrides of given items taken back and created
  again; the field's element without a box, for the event.
- `DiffApproval/index.vue`: the page's walk, what is shown and what can be
  edited by hand become values that change with a show; `scrollToCurrent` shows
  first. Not while a manual edit is open (the panel is inert then).
- The wait for a block's element moves out of the artboard's renderer to where
  both can use it.
- The event in `events/index.ts`, its listener in `CompositionRenderer`.
- Specs, seen failing first: `features/agent/rewrite-not-shown` (going to the
  third image's caption shows the image, its row is shown, the caption has its
  rectangle, the first image's row isn't shown; accepted, it is stored), a
  story's section (`proxy-mode="slot"`), and a composition's text in its second
  tab (the fixture `texts.composition` gets one).

## Left as it is

A box that isn't seen still counts as shown: a clamped text, a text behind
something else.
