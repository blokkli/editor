# The agent sees what it built

The agent designs a composition blind: it reads the rendered HTML
(`get_composition_html`), never the picture. The goal: it sees a composition as
a visitor does, after its own unpublished edits.

- **Status:** investigated on 2026-12-23, tried with the model on 2026-12-29,
  decided the same day. Being built:
  `plans/features/agent-takes-screenshots.md`.
- This file is the record of the investigation and the trial. Its first sections
  are from 2026-12-23: the frame no longer gets a state by `postMessage`, since
  a frame that is loaded for each call shows the saved state.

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

- **The preview follows changed options:** done on 2026-12-23, both a block's (a
  composition is one) and the page's own ("Header: None").
- **Images in the conversation:** done on 2026-12-23, for the user's own
  ("Images" in `docs/modules/agent/architecture.md`): references in the
  conversation, the bytes in the browser and in the open session, both
  providers, the summary, the panel.
- **Images in tool results** are what's left of it. A result's `content` is a
  string everywhere: `GenericToolResultBlock` (`shared/types.ts`), `ToolResult`
  (`shared/toolResult.ts`), the cap (`shared/resultCap.ts`), the log, both
  providers. Anthropic's `tool_result` and OpenAI's `function_call_output` take
  images (checked in the installed SDKs' types). A result could have `images`
  beside its text, as a message does.
- **Limits of Anthropic's API** (its docs, 2026-12-23): 10 MB per image; above
  20 images in a request, none may exceed 3,000 px. Images of earlier turns
  count.

## The trial with the model (2026-12-29)

A throwaway tool `view_composition` (never committed): the frame, pictures at
1280 and 390 px, the pictures in the tool's result, Anthropic's provider only.
Four conversations with Sonnet 5.6, the run `view-composition`.

- **A request with pictures in a tool result works**, and so does the
  conversation after it.
- **The model looks, and acts on what it sees.** Three facts in a row (case 12):
  the picture showed the third value on three lines, the model widened its
  column and looked again (two lines). White text over a photo (case 24): it
  judged the text readable at both widths, where the run without pictures asked
  the user to check, and it proposed an alt text for the photo from the picture.
  The programme (columns, tabs on phones): one look, nothing to fix, and nothing
  was wrong. It didn't look after a change of wording.
- **What it costs:** case 12 took 9 requests for 6 and 347,000 input tokens for
  211,000 (uncached: 44,000 for 30,000); case 24 4 for 3 and 119,000 for 82,000.
  Mostly the extra requests: a picture is 370 to 4,200 tokens. A picture takes
  2.4 to 3.1 s at 1280 px (the frame loads) and 0.9 to 1.8 s at 390 px.
- **Counters** (`<CountTo>`) were caught in the middle (142 for 800): the
  capture waits until the composition's text stays the same.
- **The tallest picture** is 2,576 px: the long edge that models from Claude 4.7
  on take without scaling it down (Anthropic's vision docs). One picture is then
  stitched from screens of 900 px. Above 20 images in a request, none may exceed
  3,000 px.
- **A scroll-driven section** (the chronicle) is stitched from several scroll
  positions: a state no visitor sees at once. The model said what it saw there
  (a text under the sticky image) and that it judged from snapshots. Whether
  what it reported is a fault of that section isn't checked.
- **A scrollbar** was in the pictures of a real Chrome (not of the headless one)
  and took its width from the window: the frame's is hidden.
- **The picture is as wide as the window,** so a composition in a narrow column
  has the page beside it, mostly white.

- **It works in a production build** (the sandbox's E2E build, served in place
  of the dev server): the strict CSP with Trusted Types and
  `Cross-Origin-Embedder-Policy: require-corp`. The same 18 pictures, of the
  seeded composition and the jubilee page's eight, and a scripted conversation
  with the pictures in its log. `img-src` there has `blob:` and no `data:`: the
  picture is made with `toBlob()`.

- **Rokka's images** (2026-12-29, images of `winterthur.rokka.io` in a test
  page, Chromium 159 and Firefox 159; Safari not run). In a frame in a canvas,
  an `<img>` without `crossorigin` loads and is left blank, one with
  `crossorigin="anonymous"` is drawn. Rokka sends `access-control-allow-origin`
  only to a request with an `Origin`, and the answer without one has
  `vary: Accept`, cached for a year. So in Chromium an image that was loaded
  without CORS fails to load with it afterwards, in the same document and from
  the cache in another: setting `crossOrigin` in the frame breaks an image that
  the editor's page has loaded. Firefox loads it. With a query parameter on the
  CORS request (`?cors=1`, which Rokka and its CDN ignore) it loads in both. The
  other order (CORS first, then without) loads in both. So a site's images need
  `crossorigin` from the start, or the capture loads them under another URL; and
  the result has to say when an image wasn't drawn.

- **Any paragraph, not only a composition** (the same day, the tool as
  `view_paragraph`): the capture finds its target by `[data-bk-uuid]` in a frame
  that is loaded for each call, so it needs no version to wait for. All 20 block
  types of the page "Blöcke" gave pictures at both widths, about 3 s a call:
  also the chart (SVG), the embed (a same-origin frame in the frame) and nested
  blocks. A small block is a strip (a title: 1280 × 37 px) without what is
  around it. A tall one comes as pictures of up to 2,576 px, four at most in a
  call, with `width` for one width and `from` for the rest; the result names
  each picture's part and what is missing.
- **With the model, on a regular paragraph** (the run `view-composition`, its
  last conversation): asked whether the Strandbad's opening hours table reads
  well on a phone, the model loaded the tool by itself, looked at the phone's
  width only, and saw that "Uhr" wrapped onto a line of its own in two rows. Its
  first fix (a no-break space) moved the break to the dash, which it saw in the
  next picture and fixed too (a word joiner); the third picture shows each time
  on one line. Ten requests, 179,000 input tokens. The fix is invisible
  characters in the content, which the reply says.

- **As screenshots of the window** (the same day, the tool as
  `take_screenshot`): what browser tools for agents do (Anthropic's browser
  toolset, Playwright MCP, Chrome DevTools MCP: the viewport is the unit, an
  element or the full page an option). The tool takes `devices` (phone 390 ×
  844, tablet 768 × 1024, desktop 1280 × 900), an optional `paragraph` to scroll
  to (80 px of the page above it stay), `screens` and `skip`. Several screens
  are one picture, side by side, each the window one further down: 6 of a phone
  (2,400 × 844 px, about 2,700 tokens), 3 of a tablet, 2 of a desktop. Each
  screen is a real scroll position, so a scroll-driven section and a sticky
  header are as a visitor sees them. The result's text names the paragraphs in
  each screen with their boxes, and what was measured (content wider than the
  window, images that weren't drawn). Tried headless on the jubilee page and on
  "Blöcke": 1.4 to 6 s a call.
- **The screenshots with the model** (the run `view-composition-2`, three
  conversations on the jubilee page): it reads a sheet as one page that goes on
  from column to column. A review of the whole page on the phone took two calls
  (12 screens) and three requests, 46,000 input tokens: it found the chronicle's
  cut-off lines above the pinned image, its gaps and pale entries, and that "600
  Hände" contradicts "600 Helferinnen und Helfer". "The section under the
  numbers" it found by looking, asked which way to fix it, changed one line of
  CSS and looked again at both devices. It said what it couldn't open (tabs,
  closed questions), and that it saw moments, not the movement. A fault of the
  POC cost calls: a paragraph was measured before the images above it had
  loaded, so the first screen missed it (fixed in the POC).

## Decided (2026-12-29)

- **When the agent looks:** a tool it calls (`take_screenshot`), not a picture
  with each write.
- **What it can look at:** the page as a window shows it, at any paragraph or
  from the top: not compositions only. A frame that is loaded for each call
  needs no version to prove that the picture is current.
- **Which widths:** the agent's choice of `devices` (phone, tablet, desktop),
  one picture each.
- **What the user sees:** the picture in the tool's row, large on a click.
- **In a background tab:** the tool answers that it can't look now.
- **How long a picture stays:** until the conversation is summarised, as the
  user's own.
- **Rokka's images:** the Rokka Nuxt module gets `crossorigin` and a parameter
  of its own on the address (Jan's, in that module). blökkli only says which
  images weren't drawn.
- **Measurements as text** (boxes, computed colours, contrast; the user's idea
  of 2026-12-12): not part of this. The result's text has the paragraphs' boxes.

## Not checked

- High-density screens: every test ran at a device pixel ratio of 1. A check of
  the build.
- Whether the agent builds better compositions with pictures. The model test
  (`.claude/skills/composition/model-test/`) can answer it.

## Sources

- [The explainer](https://github.com/WICG/html-in-canvas) (WICG)
- [Browser support](https://html-in-canvas.dev/docs/browser-support/) (a demo
  site, not Chrome's)
- [Vision](https://platform.claude.com/docs/en/build-with-claude/vision)
  (Anthropic)
