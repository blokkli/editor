# The agent sees what it built

The agent designs a composition blind: it reads the rendered HTML
(`get_composition_html`), never the picture. Moved here on 2026-12-14 from the
composition plan, which left it out on 2026-11-24 (the user).

## Today

- **No tool returns an image:** a tool result's `content` is a string
  (`GenericToolResultBlock`, `src/modules/agent/runtime/shared/types.ts`).
- **No browser API screenshots the DOM** without asking: `getDisplayMedia()`
  asks every time.

## Idea

- **Images in tool results,** as a feature of the agent module, with a capture.
  Candidates: HTML in Canvas (the proposal that draws elements into a
  `<canvas>`); a copy of the composition drawn through SVG `foreignObject`
  (modern-screenshot, html-to-image). A composition's breakpoints are container
  queries, so a copy at 375, 768 or 1280 px wide shows each without changing the
  viewport. Not chosen: a headless browser on the server.
- **A tool that measures the rendered composition** (the user's idea,
  2026-12-12): boxes, computed colours, contrast. The widths discussed: the
  canvas only; a copy of the composition's wrapper at a composition width, in
  the editor; the page in a hidden iframe at a viewport width (the responsive
  preview's URL).
