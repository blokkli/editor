A modal dialog, for a lightbox or a "read more": a click on the trigger opens it
over the page, and nothing else does. Inside the root, the trigger
(`data-part="trigger"`) and the `<dialog>` (`data-part="dialog"`), which holds
the close button (`data-part="close"`) and then the content between the tags.
`data-state="open"` or `"closed"` on the trigger and the dialog. Esc, the close
button and a click outside the dialog's box close it. The trigger's text (or an
image's alt text in `<template #trigger>`) is the dialog's name.

- **A block:** never inside a `<p>`, which the parser closes before it. Put the
  Dialog after the paragraph that mentions it.
- **The close button and the dim behind the dialog are the site's:** the same in
  every composition, with the site's icon. Place the button
  (`position: absolute` at a corner of the box), but don't restyle it, and never
  hide it: phones have no Esc. Its name is built in, in the page's language.
  With `unstyled` both are yours: `<template #close>` gives the button an icon,
  or it shows its name as text, and `::backdrop` is yours to style.
- **The dialog is the box, and yours:** give it its size (`width`, `max-width`,
  `max-height`), the padding its content needs and a background (the site's
  reset may have removed the browser's). Keep it restrained: a lightbox needs no
  frame around its image. It's centred over the page: leave its position as it
  is. Don't make it fill the viewport: what's outside its box is what closes it
  on a click.
- **A closed dialog is hidden for you:** your `display` on it applies while it's
  open.
