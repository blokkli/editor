<template>
  <div
    ref="root"
    data-part="compare"
    :style="{ '--value': String(state.value / 100) }"
    @pointerdown="onPointerdown"
    @pointermove="onPointermove"
    @pointerup="onPointerup"
    @pointercancel="onPointerup"
  >
    <div ref="before" data-part="before"><slot name="before" /></div>
    <div ref="after" data-part="after"><slot name="after" /></div>
    <slot />
    <input
      ref="input"
      type="range"
      data-part="input"
      min="0"
      max="100"
      step="1"
      :value.attr="Math.round(state.value)"
      :aria-label="label.value"
      :aria-valuetext="valueText(state.value)"
      @input="onInput"
    />
    <div
      data-part="handle"
      :data-bkc-control="unstyled ? undefined : 'handle'"
      aria-hidden="true"
    >
      <span data-part="line" />
      <span data-part="knob"
        ><ControlIcon v-if="!unstyled" control="handle"
      /></span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { inject, onMounted, useTemplateRef } from '#imports'
import {
  INJECT_IS_EDITING,
  INJECT_PROVIDER_CONTEXT,
} from '#blokkli/helpers/injections'
import ControlIcon from '../../../../mechanics/ControlIcon'
import { onReveal } from '../../../../mechanics/reveal'
import type { CompositionText } from '../../../../types'

// Before and after. The pointer is handled on the root: iOS doesn't move a
// range to a tapped point, and the native input's thumb is hidden. The input
// is there for the keyboard and screen readers. Vertical drags scroll the
// page (touch-action: pan-y, the module's rule). While editing it looks as on
// the page, at its start, and nothing moves.

const props = withDefaults(
  defineProps<{
    label: CompositionText
    value?: number
    unstyled?: boolean
  }>(),
  { value: 50, unstyled: false },
)

const isEditing = inject(INJECT_IS_EDITING, false)
const provider = inject(INJECT_PROVIDER_CONTEXT, null)
const root = useTemplateRef('root')
const input = useTemplateRef('input')
const before = useTemplateRef('before')
const after = useTemplateRef('after')

// Not reactive: a drag sets the custom property and the input itself,
// without rendering the content again, and a render (from the parent) writes
// the current value. The input's value is bound as its attribute: hydration
// sets an input's value property, which would undo a key press before it.
const state = { value: clamp(props.value) }

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 50
  return Math.round(Math.min(Math.max(value, 0), 100) * 100) / 100
}

const percent = (() => {
  try {
    return new Intl.NumberFormat(provider?.value.language || 'en', {
      style: 'percent',
    })
  } catch {
    return new Intl.NumberFormat('en', { style: 'percent' })
  }
})()

function valueText(value: number): string {
  return percent.format(Math.round(value) / 100)
}

function set(value: number) {
  state.value = clamp(value)
  const el = input.value
  if (el) {
    el.value = String(Math.round(state.value))
    el.setAttribute('aria-valuetext', valueText(state.value))
  }
  root.value?.style.setProperty('--value', String(state.value / 100))
}

let pointer: number | null = null
let rtl = false

function fromPointer(e: PointerEvent) {
  const el = root.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (!rect.width) return
  const f = (e.clientX - rect.left) / rect.width
  set((rtl ? 1 - f : f) * 100)
}

function onPointerdown(e: PointerEvent) {
  const el = root.value
  if (isEditing || !el || e.button !== 0) return
  // A link or a button in a caption keeps its click.
  if ((e.target as Element | null)?.closest('a, button')) return
  pointer = e.pointerId
  rtl = getComputedStyle(el).direction === 'rtl'
  el.setPointerCapture(e.pointerId)
  input.value?.focus({ preventScroll: true })
  fromPointer(e)
  e.preventDefault()
}

function onPointermove(e: PointerEvent) {
  if (pointer === e.pointerId) fromPointer(e)
}

function onPointerup(e: PointerEvent) {
  if (pointer !== e.pointerId) return
  pointer = null
  root.value?.releasePointerCapture(e.pointerId)
}

// While editing, a block selected elsewhere whose picture the handle covers
// fully (it starts at an edge): back to the split it starts with, or the
// middle, so both pictures are in view and can be pointed at. A picture partly
// in view stays as it is: showing it whole would cover the other one.
onReveal((element) => {
  const start = clamp(props.value)
  if (before.value?.contains(element) && state.value === 0) {
    set(start > 0 ? start : 50)
  } else if (after.value?.contains(element) && state.value === 100) {
    set(start < 100 ? start : 50)
  }
})

function onInput() {
  const el = input.value
  if (el && Number.isFinite(el.valueAsNumber)) set(el.valueAsNumber)
}

onMounted(() => {
  // A key pressed before hydration.
  const el = input.value
  if (
    el &&
    Number.isFinite(el.valueAsNumber) &&
    el.valueAsNumber !== Math.round(state.value)
  ) {
    set(el.valueAsNumber)
  }
})
</script>
