# Writing a composition component

A composition has no scripts. What moves, opens or switches is a component: a
tag the compiler knows, with a render component that holds the behaviour (state,
roles, keyboard, timing). The agent writes the tag and gives its parts their
look with CSS.

## Before writing one

- **blökkli's components** cover tabs, a choice between options, carousels,
  scrollytelling, dialogs, popovers, before and after, a range slider, the
  pointer's place, counters, countdowns and icons
  ([the list](https://docs.blokk.li/modules/composition/components)). Write one
  only for behaviour none of them has.
- **A component with blökkli's tag replaces blökkli's**
  (`defineCompositionComponent('Tabs', …)`). Stored compositions were written
  against blökkli's definition: the replacement keeps all its props and slots
  ("Changing a component" below).

## The files

`blokkli/composition/components/<Tag>/`, named after the tag:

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

// While editing, a paragraph selected on the hidden face turns the card to it.
onReveal((element) => {
  if (!front.value || !back.value) return
  const index = holderIndex([front.value, back.value], element)
  if (index !== -1) side.value = index === 0 ? 'front' : 'back'
})
</script>
```

`guide.md` beside them: see "The guide" below.

## The definition

| Key        | What                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `props`    | `string`, `text`, `number` (`min`, `max`), `time` (`2s`), `datetime` (`future`), `boolean`, `enum` (`values`); each `required` or with a `default`. Literals only; a `text` prop also takes one of the composition's texts.                                                                                                                           |
| `slots`    | `default` is what's between the tags, the others are `<template #name>`. `content` is `flow` (any markup) or `trigger` (inside a `<button>`: no links, nothing interactive). A slot can replace a prop (`replaces`), need a boolean prop (`requires`), or take no placed paragraphs (`paragraphs: false`) when its content isn't shown while editing. |
| `root`     | The element it renders as its root.                                                                                                                                                                                                                                                                                                                   |
| `parent`   | Only directly inside this component (`Tab` in `Tabs`). It has no `render.vue`: the parent renders it from its `items`.                                                                                                                                                                                                                                |
| `children` | The only components directly inside it. Its render component gets them as `items`.                                                                                                                                                                                                                                                                    |
| `inside`   | Only somewhere inside this component, at any depth (`Step` in `Steps`).                                                                                                                                                                                                                                                                               |
| `panel`    | `true` for a component with `parent` whose element is a panel (`Tab`): the compiler warns about a `display` on its class, which would show the inactive panels.                                                                                                                                                                                       |

## The render component

- **Headless:** state, roles and keyboard. Its look is the agent's CSS, through
  `data-part`, `data-state` and custom properties. Those names are the
  component's interface to stored CSS.
- **The root** is the definition's `root` element.
- **What blökkli hides:** an element with `data-part="panel"` and
  `data-state="inactive"`, at zero specificity (the agent's CSS outweighs it),
  and a closed `data-part="dialog"` or `"popover"`. Use these names for content
  that hides; the guide needn't explain how.
- **A `text` prop** arrives as a `CompositionText` (`{ name?, value }`): render
  it with `<TextSpan :text>`, which lets editors edit it in place when it's one
  of the composition's texts.
- **Items:** a component with `children` gets them as `items`, each with its
  `props`, `class`, `id`, `style` and `slots`; render an item's slot with
  `<ItemSlot :render="item.slots.default" />` from
  `#blokkli/composition/components`.
- **Buttons** take `v-blokkli-clickable`: while editing, a click on anything
  else selects the paragraph instead of reaching the element.
- **Hidden content** (an inactive panel, a closed dialog) shows a paragraph
  that's selected while editing, e.g. from the structure panel, and a text whose
  proposed change is being approved. From `#blokkli/composition/mechanics`:
  `onReveal((element) => …)` runs when exactly one paragraph in the composition
  is selected, and with the element of such a text (not always a paragraph's:
  only test which holder contains it); `holderIndex(holders, element)` says
  which holder has it, or `-1`; `useOneAtATime()` is the state, roles and
  keyboard of a tab list.

## The guide

`guide.md` is all the agent learns about the component, read in every
composition task. Write it for a reader who knows HTML and CSS but not the
component:

- what it's for, and when to use it;
- its parts and states to style (`data-part`, `data-state`, custom properties),
  and what blökkli already hides;
- one example source.

A paragraph and an example; the definition's props and slots are listed for the
agent already.

## Changing a component

A page checks each stored composition against the current definition when it
renders, and drops what doesn't fit, without a notice:

| Change                                                                  | Stored compositions                                                                                 |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| An optional prop or slot added, an enum widened, `min` or `max` changed | unchanged                                                                                           |
| A prop removed, renamed or retyped; an enum narrowed                    | the component renders without that value (the prop's default)                                       |
| A slot removed                                                          | the component renders without that slot's content; its placed paragraphs stay in Drupal, unrendered |
| A required prop added                                                   | the component is dropped, with its texts and placed paragraphs                                      |
| The component removed                                                   | the same                                                                                            |
| `render.vue`'s parts, states or structure                               | at once; stored CSS for a renamed part or state matches nothing                                     |
| `guide.md`                                                              | only compositions the agent writes from then on                                                     |

A stored source with a removed component or slot, or without a new required
prop, no longer compiles: "Compile again" and the agent's edits of that
composition fail until its source changes. A removed prop compiles with a
warning, and so does a value no longer in an enum, unless the prop is required
and the component has slots.

- **Definitions only grow:** optional props and slots, wider enums.
- **`render.vue` keeps its parts, states and structure.**
- **To change one anyway,** add a new tag beside the old one, have the agent
  move the compositions that use the old tag, then remove it. The agent writes
  in a page's original language; the structure is shared by its translations.
  Find the compositions in Drupal's database
  (`SELECT DISTINCT id FROM paragraphs_item_field_data WHERE type = 'blokkli_composition' AND behavior_settings LIKE '%<Flip%'`;
  it also matches `<FlipCard`).

**Done when** a source using the component compiles with `--strict` (SKILL.md,
"The check"), a published composition with it shows its markup in the page's
HTML for a logged-out visitor (where Nuxt renders on the server), and while
editing, a paragraph placed on a hidden part shows when it's selected in the
structure panel.
