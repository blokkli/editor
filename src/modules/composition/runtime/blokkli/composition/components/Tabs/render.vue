<template>
  <div ref="root" :style="{ '--index': current, '--count': items.length }">
    <div ref="list" data-part="list" role="tablist">
      <button
        v-for="(item, index) in items"
        :id="tabId(index)"
        :key="index"
        type="button"
        role="tab"
        data-part="trigger"
        :data-state="stateOf(index)"
        :aria-selected="index === current"
        :aria-controls="panelId(item, index)"
        :tabindex="index === current ? 0 : -1"
        @click="active = index"
        @keydown="onKeydown($event, index)"
      >
        <ItemSlot v-if="item.slots.trigger" :render="item.slots.trigger" />
        <template v-else>{{ item.props.label }}</template>
      </button>
    </div>
    <div
      v-for="(item, index) in items"
      :id="panelId(item, index)"
      :key="index"
      :class="item.class"
      :style="item.style"
      data-part="panel"
      role="tabpanel"
      :data-state="stateOf(index)"
      :aria-labelledby="tabId(index)"
      tabindex="0"
    >
      <ItemSlot :render="item.slots.default" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from '#imports'
import type { CompositionComponentItem } from '../../../../types'
import ItemSlot from '../../../../components/ItemSlot'
import { initialIndex, keyTarget } from '../../../../mechanics/oneAtATime'

// The WAI-ARIA tabs pattern, with automatic activation: an arrow key moves the
// focus and shows its tab, since every panel is already there.

const props = withDefaults(
  defineProps<{
    default?: string
    items?: CompositionComponentItem[]
  }>(),
  { items: () => [] },
)

const root = useTemplateRef('root')
const list = useTemplateRef('list')
const id = useId()

/** Each tab's value: a tab without one stands for its index. */
const values = computed(() =>
  props.items.map((item, index) =>
    typeof item.props.value === 'string' ? item.props.value : String(index),
  ),
)

const active = ref(initialIndex(values.value, props.default))

/** The active tab, within the tabs there are (while editing, they change). */
const current = computed(() =>
  Math.min(active.value, Math.max(props.items.length - 1, 0)),
)

function stateOf(index: number) {
  return index === current.value ? 'active' : 'inactive'
}

function tabId(index: number) {
  return `${id}-tab-${index}`
}

function panelId(item: CompositionComponentItem, index: number) {
  return item.id ?? `${id}-panel-${index}`
}

function onKeydown(e: KeyboardEvent, index: number) {
  const rtl = root.value
    ? getComputedStyle(root.value).direction === 'rtl'
    : false
  const target = keyTarget(index, props.items.length, e.key, {
    loop: true,
    rtl,
  })
  if (target === null) return
  e.preventDefault()
  active.value = target
  // By index: the list's children are the triggers, in order.
  const trigger = list.value?.children[target]
  if (trigger instanceof HTMLElement) trigger.focus()
}
</script>
