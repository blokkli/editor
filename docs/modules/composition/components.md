# Components

A composition has no scripts. What moves, opens or switches is a **component**:
a tag the compiler knows, with a render component that holds the behaviour. The
agent writes the tag and styles its parts with CSS.

## blökkli's components

| Tag                    | What                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------- |
| `<Tabs>`, `<Tab>`      | One panel at a time, with a tab list.                                                   |
| `<Choice>`, `<Option>` | One option at a time, as a radio group: an image switcher, a choice between plans.      |
| `<Slides>`, `<Slide>`  | A carousel that scrolls, snaps and swipes, with the site's controls.                    |
| `<Steps>`, `<Step>`    | Scrollytelling: passages that scroll past while something beside them changes.          |
| `<Dialog>`             | A modal dialog opened by its trigger: a lightbox, a "read more".                        |
| `<Popover>`            | A popover next to its trigger: a tooltip, a short explanation.                          |
| `<Compare>`            | Before and after: two pictures on top of each other, and a handle between them.         |
| `<Range>`              | A slider whose value drives CSS (`--value`).                                            |
| `<Pointer>`            | The pointer's place inside it (`--x`, `--y`), for effects that follow the mouse.        |
| `<CountTo>`            | A number that counts up when it comes into view.                                        |
| `<Countdown>`          | The time left to a moment, ticking.                                                     |
| `<Icon>`               | One of the site's icons, with an [`icons.ts`](/modules/composition/site#icons-ts) only. |

They are headless: they set the state (`data-state="active"`), the roles and the
keyboard handling, and the agent's CSS gives them their look through
`data-part`, `data-state` and custom properties. `<CountTo>` and `<Countdown>`
render in the browser only.

## A component of your own

A component of your project's is a folder in `blokkli/composition/components/`
with three files:

| File            | What                                                                   |
| --------------- | ---------------------------------------------------------------------- |
| `definition.ts` | Its tag, props and slots: what the compiler checks and stores.         |
| `render.vue`    | How it renders: a Vue component that gets the props and slots.         |
| `guide.md`      | The agent's whole text about it: what it's for, its parts, an example. |

A file with the tag of one of blökkli's replaces it: a `components/Tabs/` with
`defineCompositionComponent('Tabs', …)` is the `<Tabs>` of your compositions.

### Example: a card that turns over

::: code-group

```ts [blokkli/composition/components/Flip/definition.ts]
import { defineCompositionComponent } from '#blokkli/composition/types'

export default defineCompositionComponent('Flip', {
  props: {
    // The button's text: a literal, or one of the composition's texts.
    label: { type: 'text' },
  },
  slots: {
    front: { content: 'flow' },
    back: { content: 'flow' },
    trigger: { content: 'trigger', replaces: 'label' },
  },
  root: 'div',
})
```

```vue [blokkli/composition/components/Flip/render.vue]
<template>
  <div>
    <div
      ref="front"
      data-part="panel"
      :data-state="side === 'front' ? 'active' : 'inactive'"
    >
      <slot name="front" />
    </div>
    <div
      ref="back"
      data-part="panel"
      :data-state="side === 'back' ? 'active' : 'inactive'"
    >
      <slot name="back" />
    </div>
    <button
      v-blokkli-clickable
      type="button"
      data-part="trigger"
      :aria-pressed="side === 'back'"
      @click="side = side === 'front' ? 'back' : 'front'"
    >
      <slot name="trigger"><TextSpan :text="label" /></slot>
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, useTemplateRef } from '#imports'
import { holderIndex, onReveal } from '#blokkli/composition/mechanics'
import { TextSpan } from '#blokkli/composition/components'
import type { CompositionText } from '#blokkli/composition/types'

defineProps<{ label?: CompositionText }>()

const side = ref<'front' | 'back'>('front')
const front = useTemplateRef('front')
const back = useTemplateRef('back')

// While editing, a block selected on the hidden face turns the card to it.
onReveal((element) => {
  if (!front.value || !back.value) return
  const index = holderIndex([front.value, back.value], element)
  if (index !== -1) side.value = index === 0 ? 'front' : 'back'
})
</script>
```

````md [blokkli/composition/components/Flip/guide.md]
A card with two faces, one at a time: its button turns it over, and back. Inside
the root: `<template #front>` and `<template #back>` (each `data-part="panel"`,
`data-state="active"` or `"inactive"`), then the button (`data-part="trigger"`,
`aria-pressed="true"` while the back shows). `label` is the button's text, or
`<template #trigger>` its content.

```vue
<Flip class="card" label="Turn over">
  <template #front><ParagraphImage key="then" /></template>
  <template #back><p>The harbour around 1900.</p></template>
</Flip>
```
````

:::

### The definition

| Key        | What                                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `props`    | `string`, `text`, `number` (`min`, `max`), `time` (`2s`), `datetime` (`future`), `boolean`, `enum` (`values`). Literals; a `text` prop also takes one of the texts.          |
| `slots`    | `default` is what's between the tags, the others are `<template #name>`. `content` is `flow` (any markup) or `trigger` (inside a `<button>`: no links, nothing interactive). |
| `root`     | The element it renders as its root.                                                                                                                                          |
| `parent`   | Only directly inside this component (`Tab` in `Tabs`). It has no `render.vue`: the parent renders it from its `items`.                                                       |
| `children` | The only components directly inside it. Its render component gets them as `items`.                                                                                           |
| `inside`   | Only somewhere inside this component, at any depth (`Step` in `Steps`).                                                                                                      |
| `panel`    | Its class goes on a panel that blökkli hides while inactive.                                                                                                                 |

A slot can replace a prop (`replaces: 'label'`), need a boolean prop
(`requires`), or take no placed blocks (`paragraphs: false`) when its content
isn't shown while editing.

### The render component

- **Props** arrive with their values. A `text` prop arrives as a
  `CompositionText` (`{ name?, value }`): render it with `<TextSpan :text>`,
  which lets editors edit it in place when it's one of the composition's texts.
- **Slots** are Vue slots. A component with `children` gets them as `items`,
  each with its `props`, `class`, `id`, `style` and `slots`: render an item's
  slot with `<ItemSlot :render="item.slots.default" />`.
- **Buttons** take `v-blokkli-clickable` (see
  [Clickable](/define-blokkli/clickable)): while editing, a click on any other
  element selects the block instead of reaching it.
- **Hidden content** (an inactive panel, a closed dialog) must show a block that
  is selected while editing, for example from the structure panel, and a text
  whose proposed change the editor is asking the user to approve:
  - `onReveal((element) => …)` is called with the selected element when one
    block in the composition is selected, and with the element of such a text.
    It needn't be a block's element: only test which holder contains it;
  - `holderIndex(holders, element)` says which of the component's holders has
    it, or `-1`;
  - `useOneAtATime()` is the state, roles and keyboard handling of a tab list,
    which `<Tabs>` and `<Choice>` use.

All three come from `#blokkli/composition/mechanics`; `TextSpan` and `ItemSlot`
from `#blokkli/composition/components`.

### The guide

`guide.md` is everything the agent learns about the component: what it's for and
when to use it, its parts and states to style (`data-part`, `data-state`, custom
properties), what's hidden for the agent already, and an example. Write it for a
reader who knows CSS and HTML but not your component.

## Changing a component

A page checks each stored composition against the current definitions when it
renders, and drops what doesn't fit, without a notice:

| Change                                                                  | Stored compositions                                             |
| ----------------------------------------------------------------------- | --------------------------------------------------------------- |
| An optional prop or slot added, an enum widened, `min` or `max` changed | unchanged                                                       |
| A prop removed, renamed or retyped; an enum narrowed                    | the component renders without that value (the prop's default)   |
| A slot removed                                                          | the component renders without that slot's content               |
| A required prop added, or the component removed                         | the component is dropped, with its texts and placed blocks      |
| `render.vue`'s parts, states or structure                               | at once: stored CSS for a renamed part or state matches nothing |
| `guide.md`                                                              | only compositions the agent writes from then on                 |

So a definition only grows, and `render.vue` keeps its parts and states. To
change a component anyway, add one with a new tag, have the agent move the
compositions over, then remove the old one. The same holds for a paragraph type
that compositions place: removing its component for compositions drops its
blocks from them.
