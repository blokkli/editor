# The agent sees what it built

The agent designs a composition blind: it reads the rendered HTML
(`get_composition_html`), never the picture. The goal: it sees a composition as
a visitor does, after its own unpublished edits.

- **Status:** investigated on 2026-12-23, feasible; not designed or built yet.
- **Next:** the design (below, "To decide"), reviewed by a second agent, then
  the build.
- This replaces the note in `plans/features/` from 2026-12-14.

## The approach

Chosen by trial: **a same-origin frame inside a canvas** ("HTML in canvas", the
user's idea).

1. The editor opens an invisible frame with the page in the preview mode
   (`?blokkliPreview=<uuid>`), as the responsive preview does. The frame is a
   child of a `<canvas content="drawable">`.
2. The frame gets the changed state from the editor, by `postMessage`.
3. In the canvas's `paint` event, `drawElementImage(frame, …)` draws the part of
   the frame that holds the composition. `toBlob()` makes a JPEG of it.
4. The picture is the tool's result.

The editor's page doesn't move into a canvas, and nothing changes for visitors.
Wrapping the editor's page itself (the slot of `EditProvider`) wasn't tried: the
frame makes it unnecessary, shows the page without the editor's own elements,
and can have any width.

The core of the trial:

```js
// box: fixed at 0/0, 1280 x 900, opacity 0, z-index -1, overflow hidden, inert
canvas.setAttribute('content', 'drawable')
frame.setAttribute('drawable', '')
canvas.append(frame)
box.append(canvas)

// Once the frame shows the current version, with its images decoded, its
// animations finished and its fonts loaded. r: the composition in the frame.
canvas.addEventListener(
  'paint',
  () => {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawElementImage(frame, r.x, r.y, r.width, r.height, 0, 0, w, h)
  },
  { once: true },
)
canvas.requestPaint()
```

## What the trial showed

On the jubilee page, with Chrome 158, compared with Playwright's screenshots of
the same page:

- **Same picture:** most compositions differ in less than 0.1% of the pixels, at
  1280 and at 390 px. What differed more were running animations (entrances,
  numbers that count up) and a shift of half a pixel.
- **Unpublished changes show:** `edit_composition` made a text white on beige,
  and the next picture showed it.
- **Time:** 1 to 1.5 s until the frame is ready (dev server), then about 0.1 s
  per picture.
- **Size:** 1280 × 654 px is 1,104 tokens (28 × 28 px each,
  `⌈w / 28⌉ × ⌈h / 28⌉`) and about 100 KB as a JPEG at quality 0.85. A phone's
  width is about 450 tokens.

### Browsers

| Browser                     | State                                                                |
| --------------------------- | -------------------------------------------------------------------- |
| Chrome, Chromium, Brave 158 | on by default (tested)                                               |
| Chrome 157                  | on by default, from secondary sources                                |
| Chromium 156                | only with a flag, and with the old attribute `layoutsubtree` as well |
| Edge                        | not checked                                                          |
| Firefox, Safari             | not available                                                        |

Where it's missing, the tool isn't offered and the agent works as today. Detect
it with `'drawElementImage' in CanvasRenderingContext2D.prototype` and
`'requestPaint' in HTMLCanvasElement.prototype`.

### Rules of the API, each tested

- **The canvas must touch the window.** Entirely outside it (`left: -10000px`,
  as the measuring frame), the picture is blank, without an error. Fine:
  `opacity: 0`, `z-index: -1`, `clip-path`, a box of 1 × 1 px with
  `overflow: hidden`. An error: `visibility: hidden`, `content-visibility`.
- **The frame draws only its own window.** What lies below its fold needs a
  taller frame or a scroll.
- **Draw in the `paint` event,** asked for with `canvas.requestPaint()`.
- **Never remove the canvas in that event** or in a promise it resolves: Chrome
  158 then hangs or crashes the tab. A task later (`setTimeout`) is fine. Chrome
  160 has it fixed.
- **In a background tab there is no `paint` event:** no picture until the user
  is back.
- **Images from another origin are left out,** silently. With `crossorigin` and
  the server's CORS header they are drawn; setting `img.crossOrigin` in the
  frame afterwards works too.
- **Dialogs and fixed elements** are drawn.
- **A `<canvas>` in the frame** (a chart with ECharts' canvas renderer) was
  drawn in one case and blank in others: unreliable. SVG charts are fine.

### In blökkli

- **Is the picture current?** The renderer's `data-bkc` equals the `version`
  that the composition's tools return. Wait for it before drawing: a frame that
  lags behind gives an outdated picture, without any sign of it.
- **`vh` in a composition:** a frame as tall as the page made the jubilee page
  65,000 px high. Keep the frame at a usual height (900 px), make it as tall as
  the composition only when that doesn't change the composition's height, else
  take one picture per screen.
- **Animations:** `document.getAnimations()` and `finish()` skip CSS's to their
  end. Scroll-driven ones follow the scroll position. `<CountTo>` counts in
  JavaScript: wait for it, or ask for reduced motion.
- **Images:** set `loading="eager"` and wait for `decode()`, then for
  `document.fonts.ready`.

## What it needs

- **The preview follows changed options:** done on 2026-12-23. A composition is
  an option, and the preview only heard of options changed in the options form.
- **The page's own options in the preview:** open. "Header: None" on an
  editorial page never reaches it, not even when it's opened anew. It matters
  only when the agent looks at more than a composition.
- **Pictures in tool results.** The largest part. A result's `content` is a
  string everywhere: `GenericToolResultBlock` (`shared/types.ts`), `ToolResult`
  (`shared/toolResult.ts`), the cap (`shared/resultCap.ts`), the log, the
  transcript, both providers. Anthropic's `tool_result` and OpenAI's
  `function_call_output` take images (checked in the installed SDKs' types).
- **Limits of Anthropic's API** (its docs, 2026-12-23): 10 MB per image; above
  20 images in a request, none may exceed 3,000 px. Images of earlier turns
  count.

## To decide

- **How long a picture stays in the conversation.** The history is append-only,
  so every later request sends it again, and it's stored with the conversation
  (16 MB per request in the sandbox). Candidates: keep them all with a limit per
  conversation; a reference to a file at the provider; leave them out when a
  conversation is stored or summarised.
- **When the agent looks:** a tool it calls, or a picture with each result of
  `create_composition` and `edit_composition`.
- **What it can look at:** compositions only, or any paragraph and the page.
- **Which widths:** the agent's choice, or a fixed pair (desktop and phone).
- **What the user sees:** the picture in the tool's line, or only that the agent
  looked.
- **In a background tab:** wait for the user, or answer that it can't look now.
- **Measurements as well** (the user's idea, 2026-12-12): boxes, computed
  colours, contrast, as text. They would work in every browser and for models
  without vision.

## Not checked

- Whether Rokka sends CORS headers for its images.
- Whether it works in a production build: `Cross-Origin-Embedder-Policy` and the
  strict CSP. The responsive preview's frame works there.
- High-density screens: every test ran at a device pixel ratio of 1.
- Whether the agent builds better compositions with pictures. The model test
  (`.claude/skills/composition/model-test/`) can answer it.

## Sources

- [The explainer](https://github.com/WICG/html-in-canvas) (WICG)
- [Browser support](https://html-in-canvas.dev/docs/browser-support/) (a demo
  site, not Chrome's)
- [Vision](https://platform.claude.com/docs/en/build-with-claude/vision)
  (Anthropic)
