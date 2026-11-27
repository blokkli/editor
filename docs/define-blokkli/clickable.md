# Clickable Elements

While editing, a click on a block selects it, and a double click opens its form.
The editor draws its overlays on a canvas above the page, which takes every
click, so a block's own controls (a slider's arrows, a tab, a `<summary>`) never
get one.

Mark such a control with `v-blokkli-clickable`. Once its block is selected, a
click on it goes to the control instead:

```vue [Slider.vue]
<template>
  <div>
    <div class="track">…</div>
    <button v-blokkli-clickable type="button" @click="previous">
      Previous
    </button>
    <button v-blokkli-clickable type="button" @click="next">Next</button>
  </div>
</template>
```

When not editing, the directive does nothing.

## How It Behaves

- **The first click selects the block,** as for any block. Then clicks on the
  control go to it, and the selection stays.
- **No double click:** two quick clicks on the control are two clicks on it.
  They don't open the block's form.
- **Ctrl and Shift select as usual:** with either held, the click toggles the
  block's selection.
- **Only a `click` event:** the control gets no `pointerdown`, `mousedown` or
  focus. A component that reacts to those (some tab components do) won't react.
  Neither does the keyboard: the editor keeps the focus.
- **In every edit mode,** also read-only: it only changes what's visible.
- **A nested block's controls** need that block selected, not its parent.

## Where Not to Use It

- **Not on links or submit buttons:** they would take the editor away. A
  clickable inside a link is ignored.
- **Not around an editable:** an [editable field](/define-blokkli/editable)
  inside a clickable can't be opened with the pointer. Render the editable
  instead of the control while editing, as an accordion's title does.
- **Only inside blocks:** the page's own markup isn't covered.
- **On a `<summary>`,** not on its `<details>`: a click on the summary opens and
  closes it.

The selection feature passes the clicks: with the feature disabled, nothing is
clickable.

When the content shown one at a time is blocks (the slides of a slider, each a
block), use [proxy mode](/define-blokkli/proxy-mode) instead: the blocks then
stay editable in place.
