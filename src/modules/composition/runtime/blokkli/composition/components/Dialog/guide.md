A modal dialog, for a lightbox or a "read more": a click on the trigger opens it
over the page, and nothing else does. Inside the root, the trigger
(`data-part="trigger"`) and the `<dialog>` (`data-part="dialog"`), which holds
the close button (`data-part="close"`) and then the content between the tags.
`data-state="open"` or `"closed"` on the trigger and the dialog. Esc, the close
button and a click outside the dialog's box close it. The trigger's text (or an
image's alt text in `<template #trigger>`) is the dialog's name.

- **A block:** never inside a `<p>`, which the parser closes before it. Put the
  Dialog after the paragraph that mentions it.
- **The close button's name is built in,** in the page's language. Without
  `<template #close>` it shows that text; with one it shows it instead (an icon:
  `<template #close><Icon name="close" /></template>`). Never hide it: phones
  have no Esc.
- **The dialog is the box:** give it its size (`width`, `max-width`,
  `max-height`), a padding, a background and a border or shadow (the site's
  reset may have removed the browser's), and the dim behind it with `::backdrop`
  (`.lightbox [data-part='dialog']::backdrop { background: rgb(0 0 0 / 0.7) }`).
  It's centred over the page: leave its position as it is. Don't make it fill
  the viewport: what's outside its box is what closes it on a click.
- **A closed dialog is hidden for you:** your `display` on it applies while it's
  open.
