<template>
  <div ref="root" :style="{ '--index': current, '--count': items.length }">
    <div
      ref="list"
      data-part="list"
      role="radiogroup"
      :aria-label="label.value"
    >
      <button
        v-for="(item, index) in items"
        :key="index"
        v-blokkli-clickable
        type="button"
        role="radio"
        data-part="trigger"
        :data-state="stateOf(index)"
        :aria-checked="index === current"
        :aria-controls="panelId(item, index)"
        :tabindex="index === current ? 0 : -1"
        @click="active = index"
        @keydown="onKeydown($event, index)"
      >
        <ItemSlot v-if="item.slots.trigger" :render="item.slots.trigger" />
        <TextSpan v-else :text="asText(item.props.label)" />
      </button>
    </div>
    <div
      v-for="(item, index) in items"
      :id="panelId(item, index)"
      :key="index"
      :class="item.class"
      :style="item.style"
      data-part="panel"
      :data-state="stateOf(index)"
    >
      <ItemSlot :render="item.slots.default" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId, useTemplateRef } from '#imports'
import { asText } from '../../../../types'
import type {
  CompositionComponentItem,
  CompositionText,
} from '../../../../types'
import ItemSlot from '../../../../components/ItemSlot'
import TextSpan from '../../../../components/TextSpan'
import { useOneAtATime } from '../../../../mechanics/useOneAtATime'

// The WAI-ARIA radio group pattern: the arrows, in both directions, move the
// focus and check the option they reach.

const props = withDefaults(
  defineProps<{
    default?: string
    label: CompositionText
    items?: CompositionComponentItem[]
  }>(),
  { items: () => [] },
)

const id = useId()

const { active, current, stateOf, onKeydown } = useOneAtATime({
  values: () => props.items.map((item) => String(item.props.value)),
  initial: props.default,
  list: useTemplateRef('list'),
  root: useTemplateRef('root'),
  arrows: 'both',
})

function panelId(item: CompositionComponentItem, index: number) {
  return item.id ?? `${id}-panel-${index}`
}
</script>
