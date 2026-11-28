A popover next to its trigger, for a tooltip, a short explanation or a small
menu: a click on the trigger opens it, a click elsewhere or Esc closes it, and
only one is open at a time. Inside the root, a `<span>`, the trigger
(`data-part="trigger"`) and the popover (`data-part="popover"`, a `<span>` too)
with the content between the tags. `data-state="open"` or `"closed"` on both.

- **In running text,** a Popover can stand inside a `<p>`, with only phrasing
  content (text, `<strong>`, `<em>`): a block there breaks the paragraph. A menu
  (a `<ul>` of links) goes outside a `<p>`.
- **It opens below its trigger,** flipped where there's no room, by a rule that
  any selector of yours outweighs. Place it elsewhere with `position-area`
  (`position-area: block-start` above it); it's anchored to its trigger already,
  so write no `anchor-name`. A gap is a `margin`.
- **Style the popover:** a padding, a background and a border or shadow (the
  site's reset may have removed the browser's).
- **A closed popover is hidden for you:** your `display` on it applies while
  it's open.
