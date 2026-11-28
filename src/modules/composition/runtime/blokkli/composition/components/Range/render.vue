<template>
  <div
    ref="root"
    :style="{ '--value': String(fraction(state.value, min, max)) }"
  >
    <slot />
    <input
      ref="input"
      type="range"
      data-part="input"
      :min
      :max
      :step="scale.step"
      :value.attr="state.value"
      :aria-label="label"
      @input="sync"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, useTemplateRef } from '#imports'
import { fraction, scaleOf, startValue } from '../../../../mechanics/range'

// A native slider: its value, from min to max, as --value from 0 to 1 on the
// root, for the content. While editing it shows its start: the canvas takes
// the pointer.

const props = defineProps<{
  label: string
  min: number
  max: number
  step: number
  value?: number
}>()

const root = useTemplateRef('root')
const input = useTemplateRef('input')
const scale = scaleOf(props.min, props.max, props.step)

// Not reactive: dragging sets the custom property itself, without rendering
// the content again, and a render (from the parent) writes the current value.
// The input's value is bound as its attribute: hydration sets an input's
// value property, which would undo a drag made before it.
const state = {
  value: startValue(props.min, props.max, scale.step, props.value),
}

function sync() {
  const el = input.value
  if (!el || !Number.isFinite(el.valueAsNumber)) return
  state.value = el.valueAsNumber
  root.value?.style.setProperty(
    '--value',
    String(fraction(state.value, props.min, props.max)),
  )
}

onMounted(sync)
</script>
