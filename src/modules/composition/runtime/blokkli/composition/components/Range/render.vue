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
      :aria-label="label.value"
      @input="sync"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, useTemplateRef } from '#imports'
import {
  fraction,
  scaleOf,
  startValue,
  visualValue,
} from '../../../../mechanics/range'
import { onReveal } from '../../../../mechanics/reveal'
import type { CompositionText } from '../../../../types'

// A native slider: its value, from min to max, as --value from 0 to 1 on the
// root, for the content. While editing it shows its start, and the value of a
// block selected elsewhere: the canvas takes the pointer.

const props = defineProps<{
  label: CompositionText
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

function show(value: number) {
  state.value = value
  root.value?.style.setProperty(
    '--value',
    String(fraction(value, props.min, props.max)),
  )
}

function sync() {
  const el = input.value
  if (!el || !Number.isFinite(el.valueAsNumber)) return
  show(el.valueAsNumber)
}

// While editing, the value of a block selected elsewhere: the one its
// content's `--v` names.
onReveal((element) => {
  if (!root.value?.contains(element)) return
  const value = visualValue(
    getComputedStyle(element).getPropertyValue('--v'),
    props.min,
    props.max,
    scale.step,
  )
  if (value === null) return
  if (input.value) input.value.value = String(value)
  show(value)
})

onMounted(sync)
</script>
