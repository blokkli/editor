# axe and the hidden editor

Jan, 2026-12-31: when the agent's composition tools run the checks, the editor
is hidden for a moment, and the artboard's position is lost after it. Is the
hiding still needed, now that axe only reports what is the content's? Measured
the same day; nothing is decided.

## What happens today

axe is the only analyzer with `requireRawPage`. For it, the "Analyze" panel and
the agent's checks (`runPageChecks`) set `ui.isAnalyzing`: the editor's elements
are hidden (`.bk-is-analyzing`), and the artboard is unmounted
(`features/artboard/index.vue`), so the page is a plain document for the run.

## Measured

In a sandbox of the German site, axe run with the editor hidden (as today) and
with the editor shown (at the top, scrolled, zoomed out, with a sidebar).

- **The jubilee page (seven compositions): still needed.** Hidden, the contrast
  check looks at 126 texts and decides 124. With the editor shown it looks at 13
  (6 when scrolled) and decides none: "the background could not be determined,
  another element overlaps it". `avoid-inline-spacing` looks at 1 of 14. Every
  other rule is the same.
- **Six pages without compositions: no finding differs** (front page, the page
  of all blocks, budget, an office, a news item, an event; the Strandbad page
  too). The one difference: `avoid-inline-spacing` passes fewer elements, those
  with a `style` attribute that are out of the window (a chart's). In the scope
  `content`, a paragraph only gets the rules of what an editor enters
  (`CONTENT_CATEGORIES`), and of these only that one looks at what is on screen.
- **Leaving the artboard in place doesn't work:** with only the editor's layers
  made invisible, with and without the page's clipping removed, the result was
  the same as with the editor shown.
- **The position:** kept when the setting "Persist position and zoom" is on (the
  default), lost when it's off (y −2428 became 0). The artboard restores only
  from the persisted state when it mounts again.
- **The run takes** about 100 ms on these pages (540 ms on the page of all
  blocks), plus two frames.
- **The preview in an iframe** (Jan's other idea) wasn't tried. A sign against
  it: axe names an element by a selector that it makes up per run, and 8 of 144
  selectors of one page differed between two runs in the same document (a
  sidebar was open in one). A selector of the preview's document won't reliably
  find the editor's element.

## Recommended

1. **The position survives the hiding, whatever the setting:** the artboard
   keeps its last position and zoom in memory when it unmounts, and starts from
   it when it mounts again. The setting stays what it is for: a reload.
2. **No hiding where it changes nothing:** in the scope `content`, on a page
   without markup that is content (`bk-analyze-full`, a composition's), axe runs
   with the editor shown. `requireRawPage` then depends on the page. What is
   given up: `avoid-inline-spacing` for what is out of the window.
3. **The hiding stays** for a page with compositions and for the scope `page`.
   Not the iframe.

## Open

- Whether 2 is worth it: it changes nothing for a page with compositions, which
  is where Jan saw it. It spares every other page the blink.
- Whether the position is lost on Jan's machine with the setting on: not
  reproduced.
