Before and after: two pictures on top of each other, and a handle that shows
more of the one or the other. Pressing or dragging anywhere moves it, the arrow
keys too. Inside the root (`data-part="compare"`), in this order:
`<template #before>` (`data-part="before"`, at the start: the left), then
`<template #after>` (`data-part="after"`), what's between its tags (on top of
both: captions), the slider screen readers use (`data-part="input"`, hidden),
and the handle (`data-part="handle"`, with `data-part="line"` and
`data-part="knob"`). `label` names the slider; `value` (0 to 100, 50 by default)
is where the handle starts.

```vue
<Compare class="seefeld" label="Seefeld around 1900 and today">
  <template #before><ParagraphImage key="1900" media="22" /></template>
  <template #after><ParagraphImage key="today" media="1" /></template>
  <p class="tag tag-then">Around 1900</p>
  <p class="tag tag-now">Today</p>
</Compare>
```

- **The pictures are stacked and clipped for you,** and the handle sits at the
  value: give the root its size (`aspect-ratio`, a `max-width`), and the
  pictures the same ratio (their `:image-style`'s `ratio`), so they fill it.
- **The handle is the site's,** the same in every composition: don't restyle it.
  With `unstyled` it's yours: give the line and the knob their look; their place
  stays the module's.
- **Captions only:** what lies on top is text. A press anywhere drags, so no
  links there. Each lies on the pictures at the top start, as wide as its text:
  move it with `align-self` and `justify-self` (`end` for the bottom or the
  end), and a margin. Two in the same place lie on each other.
- **While editing,** it looks as on the page, at its start, and the handle
  doesn't move.
