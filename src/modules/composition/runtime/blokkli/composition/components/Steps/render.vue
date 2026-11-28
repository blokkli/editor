<template>
  <div
    ref="root"
    :style="{ '--index': String(state.active), '--count': String(count) }"
  >
    <slot />
  </div>
</template>

<script setup lang="ts">
import {
  inject,
  onBeforeUnmount,
  onMounted,
  provide,
  readonly,
  ref,
  useTemplateRef,
} from '#imports'
import { INJECT_IS_EDITING } from '#blokkli/helpers/injections'
import {
  INJECT_STEPS,
  activeStep,
  lineMargins,
} from '../../../../mechanics/steps'
import type { StepEntry } from '../../../../mechanics/steps'

// Scrollytelling: the step at the line is active. An observer with a root of
// no height at the line sees a step's edge cross it. While the root is near,
// scroll events catch the jumps the observer can't see (Home, an anchor, a
// restored position): from a gap between steps to another one, no step's
// intersection changes.
//
// While editing it stays on its first step. The artboard moves the page with
// transforms, not by scrolling, so a sticky visual stays at the top of the
// steps: following the artboard, it would switch while out of view.

const props = withDefaults(
  defineProps<{
    offset?: number
    /** From the renderer: the steps inside. */
    count?: number
  }>(),
  { offset: 0.5, count: 0 },
)

const isEditing = inject(INJECT_IS_EDITING, false)
const root = useTemplateRef('root')
const active = ref(0)

// What the root's style shows, not reactive: a step change sets the custom
// property itself, without rendering the content again, and a render (from
// the parent) writes the current value.
const state = { active: 0 }

const entries = new Set<StepEntry>()
const { top, margin } = lineMargins(props.offset)

let lineObserver: IntersectionObserver | null = null
let nearObserver: IntersectionObserver | null = null
let resizeObserver: ResizeObserver | null = null
let frame = 0
let listening = false

function compute(line?: number) {
  const el = root.value
  if (!el) return
  const at = line ?? (document.documentElement.clientHeight * top) / 100
  const tops: (number | null)[] = []
  for (const entry of entries) {
    const index = entry.index()
    if (index === undefined) continue
    tops[index] = entry.el.getClientRects().length
      ? entry.el.getBoundingClientRect().top
      : null
  }
  const next = activeStep(tops, at)
  if (next === null || next === state.active) return
  state.active = next
  active.value = next
  el.style.setProperty('--index', String(next))
}

function schedule() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    compute()
  })
}

function listen(on: boolean) {
  if (on === listening) return
  listening = on
  if (on) {
    window.addEventListener('scroll', schedule, {
      capture: true,
      passive: true,
    })
    window.addEventListener('resize', schedule, { passive: true })
    schedule()
  } else {
    window.removeEventListener('scroll', schedule, { capture: true })
    window.removeEventListener('resize', schedule)
  }
}

provide(INJECT_STEPS, {
  active: readonly(active),
  register(entry) {
    entries.add(entry)
    // A step that mounts after this one (its chunk came later).
    lineObserver?.observe(entry.el)
  },
  unregister(entry) {
    entries.delete(entry)
    lineObserver?.unobserve(entry.el)
  },
})

onMounted(() => {
  const el = root.value
  if (!el || isEditing) return
  lineObserver = new IntersectionObserver(
    (changes) => compute(changes[0]?.rootBounds?.top),
    { root: document, rootMargin: margin },
  )
  for (const entry of entries) lineObserver.observe(entry.el)
  nearObserver = new IntersectionObserver(
    (changes) => listen(changes.some((change) => change.isIntersecting)),
    { root: document, rootMargin: '100% 0px' },
  )
  nearObserver.observe(el)
  // A step gets its box when its tab or dialog opens.
  resizeObserver = new ResizeObserver(schedule)
  resizeObserver.observe(el)
})

onBeforeUnmount(() => {
  lineObserver?.disconnect()
  nearObserver?.disconnect()
  resizeObserver?.disconnect()
  listen(false)
  cancelAnimationFrame(frame)
})
</script>
