<template>
  <div ref="root" :style="{ '--x': String(pos.x), '--y': String(pos.y) }">
    <slot />
  </div>
</template>

<script setup lang="ts">
import { inject, onBeforeUnmount, onMounted, useTemplateRef } from '#imports'
import { INJECT_IS_EDITING } from '#blokkli/helpers/injections'

// The pointer's place inside the root, from 0 to 1, as --x and --y: 0.5 at
// first, and where it left. A mouse or a pen only: on a touch screen a move
// is a scroll. Not while editing (the canvas takes the pointer), and not under
// reduced motion: following the pointer is movement from an interaction.

const isEditing = inject(INJECT_IS_EDITING, false)
const root = useTemplateRef('root')

// Not reactive: a move sets the custom properties itself, without rendering
// the content again, and a render (from the parent) writes the current ones.
const pos = { x: 0.5, y: 0.5 }

let frame = 0
let last: PointerEvent | null = null

function toFraction(value: number): number {
  return Math.round(Math.min(Math.max(value, 0), 1) * 1000) / 1000
}

function apply() {
  frame = 0
  const el = root.value
  if (!el || !last) return
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  pos.x = toFraction((last.clientX - rect.left) / rect.width)
  pos.y = toFraction((last.clientY - rect.top) / rect.height)
  el.style.setProperty('--x', String(pos.x))
  el.style.setProperty('--y', String(pos.y))
}

function onPointermove(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  last = e
  if (!frame) frame = requestAnimationFrame(apply)
}

onMounted(() => {
  if (
    isEditing ||
    !root.value ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return
  }
  root.value.addEventListener('pointermove', onPointermove, { passive: true })
})

onBeforeUnmount(() => {
  root.value?.removeEventListener('pointermove', onPointermove)
  cancelAnimationFrame(frame)
})
</script>
