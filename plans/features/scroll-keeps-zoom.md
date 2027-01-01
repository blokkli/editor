# A scroll to a block keeps the zoom

Proposed 2027-01-01. Jan hands the fix to the agent that works on
`artboard-deluxe` (2027-01-01); blökkli's part waits for the library's release.

## What happens today

- **Every scroll of the editor** goes through four calls in
  `src/runtime/editor/features/artboard/Renderer.vue` (to a block, to an
  element, to a rect, to the selection), all with `scale: 'none'`.
- **`artboard-deluxe` 0.2.0 takes `'none'` as the scale 1** (`targetScale` in
  its `src/artboard/createArtboard.ts`, since its first commit). Its own type
  says: "None: Keeps the current artboard scale." Its tests all start at the
  scale 1, so none shows it.
- **Measured** (`/en/blocks` at 50 %, the whole page in view at x 400, a block
  below the window, `scrollIntoView` with its uuid): the zoom ends at 100 %. The
  page's left edge stays at 400 while the page grows from 640 to 1280 px, so it
  ends 466 px right of what the window shows of it: a scroll up or down keeps
  the offset across, which was right for the old size.
- **Who scrolls:** every change while a block is selected (`EditProvider`, after
  the state's reload), the selection moved with the keyboard, the structure
  list, a search result, a comment, undo and redo, duplicate and delete, a drop
  slot of a keyboard drag, a finding of "Analyze", the approval's current
  change, and everything the agent scrolls to. Each only when its target is less
  than 75 % in view (the agent's: 20 %).

## Decided

1. **Every scroll keeps the zoom,** none excepted (recommended). A scroll brings
   something into view; the zoom is the user's. What wants to zoom has `'full'`
   and `'blocking'` (`scaleToFit` uses the second).
2. **Where it's fixed:**
   - **A, in `artboard-deluxe`** (taken): `'none'` keeps the scale the artboard
     has, or the one it is animating to (`getFinalScale()`), as its type says.
     Not the function's last `return 1` as a whole: `'blocking'` without
     blocking rects falls through to it too (`scaleToFit()`), and stays. Tests
     at another scale than 1 (animated and instant, each axis,
     `scrollElementIntoView`), a release 0.2.1. blökkli then needs `^0.2.1` and
     no change of its code.
   - **B, in blökkli:** it computes the offset itself and calls `animateTo`. A
     copy of the library's alignment and of its maths for the area beside the
     sidebars (neither is exported), about 60 lines, and the library keeps the
     bug.
3. **Who changes the library:** the agent that works on it, from a brief of
   this finding. Jan releases.

## blökkli's part, after the release

- `package.json` and `bun.lock`.
- E2E, seen failing with 0.2.0:
  - `features/analyze/artboard-position.test.ts`, "a composition out of view is
    scrolled to": it starts at 50 % and doesn't look at the zoom after. It
    expects it kept.
  - a new case for the editor's own scrolls at 50 % (a block, an element, the
    selection, a rect): the zoom stays, the target is in view, and a scroll up
    or down leaves the page where it was across.
- The list's entry goes, and this file.

Not changed: when a scroll happens (`inView`), the reset of the zoom and the fit
to the window.
