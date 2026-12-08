A card with two faces, one at a time: its button turns it over, and back. Inside
the root, in this order: `<template #front>` (`data-part="panel"`,
`data-side="front"`), `<template #back>` (`data-part="panel"`,
`data-side="back"`) and the button (`data-part="trigger"`, `aria-pressed="true"`
while the back shows). Each face has `data-state="active"` or `"inactive"`.
`label` is the button's text, or `<template #trigger>` its content.

```vue
<Flip class="card" label="Turn over">
  <template #front><ParagraphImage key="then" media="22" /></template>
  <template #back><p>The harbour around 1900.</p></template>
</Flip>
```

- **The inactive face is hidden for you:** style the faces and the button.
- **While editing,** a block selected on the hidden face turns the card to it.
