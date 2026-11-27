A carousel: one slide at a time on a track that scrolls and snaps, and swipes on
touch screens. Inside the root, in this order: the track (`data-part="track"`)
with a `<div>` per slide (`data-part="slide"`; a `<Slide>`'s class goes on it),
the previous and next buttons (`data-part="prev"`, `"next"`), and the dots
(`data-part="dots"`, a button per slide, `data-part="dot"`).
`data-state="active"` or `"inactive"` on slides and dots; `--index` and
`--count` on the root. Without `loop`, the buttons at an end get
`aria-disabled="true"`: style `[aria-disabled='true']`.

- **The track already scrolls and snaps,** one slide per view: a rule that any
  selector of yours outweighs. For a peek of the next slide, give the slide a
  `width` (`width: 85%`), and `scroll-snap-align: center` for a peek on both
  sides. Keep to one slide per view: with several, the last dots never become
  active (hide the dots then). The track clips what sticks out of a slide, a
  shadow too.
- **The buttons' names are built in,** in the page's language. Without
  `<template #prev>`/`<template #next>` they show that text; with one they show
  it instead (an icon: `<template #prev><Icon name="arrow-left" /></template>`).
- **A dot shows its slide's `<template #trigger>`** (a thumbnail), or nothing
  and takes the slide's `label` as its name: style it as a dot.
