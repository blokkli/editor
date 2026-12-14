# An analyzer for a composition image's displayed width

A placed image's `sizes` comes from the agent's widths (`:image-style`) and the
project's layout (`tokens.ts`), not from the rendered box. Moved here on
2026-12-14 from the composition plan.

## Today

- `sizes` and `<picture>`'s `media` only know the window; a composition's
  breakpoints are container queries.
- `sizes="auto"` (lazy images only) isn't in Safari.
- Measuring on the client would leave server-rendered heroes without an image
  until hydration.

A wrong width costs bytes or sharpness, and nothing says so.

## Idea

An analyzer in the editor that compares each placed image's displayed width with
the width of the source the browser picked, after rendering, and lists the
images whose source is much larger or smaller.
