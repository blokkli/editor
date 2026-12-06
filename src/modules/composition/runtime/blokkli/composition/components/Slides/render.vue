<template>
  <div
    role="group"
    :aria-roledescription="texts.carousel"
    :style="{ '--index': current, '--count': items.length }"
  >
    <div ref="track" data-part="track">
      <div
        v-for="(item, index) in items"
        :id="item.id"
        :key="index"
        :class="item.class"
        :style="[item.style, isHidden(index) ? { display: 'none' } : undefined]"
        data-part="slide"
        role="group"
        :aria-roledescription="texts.slide"
        :aria-labelledby="dotId(index)"
        :data-state="stateOf(index)"
      >
        <ItemSlot :render="item.slots.default" />
      </div>
    </div>
    <button
      v-blokkli-clickable
      type="button"
      data-part="prev"
      :data-bkc-control="unstyled ? undefined : 'prev'"
      :aria-label="!unstyled || slots.prev ? texts.prev : undefined"
      :aria-disabled="isBlocked(-1) ? 'true' : undefined"
      @click="step(-1)"
    >
      <slot v-if="unstyled" name="prev">{{ texts.prev }}</slot>
      <ControlIcon v-else control="prev" />
    </button>
    <button
      v-blokkli-clickable
      type="button"
      data-part="next"
      :data-bkc-control="unstyled ? undefined : 'next'"
      :aria-label="!unstyled || slots.next ? texts.next : undefined"
      :aria-disabled="isBlocked(1) ? 'true' : undefined"
      @click="step(1)"
    >
      <slot v-if="unstyled" name="next">{{ texts.next }}</slot>
      <ControlIcon v-else control="next" />
    </button>
    <div data-part="dots">
      <button
        v-for="(item, index) in items"
        :id="dotId(index)"
        :key="index"
        v-blokkli-clickable
        type="button"
        data-part="dot"
        :data-bkc-control="unstyled || item.slots.trigger ? undefined : 'dot'"
        :data-state="stateOf(index)"
        :aria-current="index === current ? 'true' : undefined"
        :aria-label="item.slots.trigger ? undefined : String(item.props.label)"
        @click="show(index)"
      >
        <ItemSlot v-if="item.slots.trigger" :render="item.slots.trigger" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useSlots,
  useTemplateRef,
} from '#imports'
import { INJECT_IS_EDITING } from '#blokkli/helpers/injections'
import type { CompositionComponentItem } from '../../../../types'
import ItemSlot from '../../../../components/ItemSlot'
import ControlIcon from '../../../../mechanics/ControlIcon'
import { useMechanicTexts } from '../../../../mechanics/useMechanicTexts'
import { holderIndex, onReveal } from '../../../../mechanics/reveal'

// A carousel. On the page, a scroll-snap track: the scroll sets the index,
// and previous, next and the dots only scroll it. While editing, a pager: the
// track doesn't scroll, the inactive slides are hidden, the buttons set the
// index. The editor follows no nested scrolling, so blocks in a scrolled
// track would get stale rectangles.

const props = withDefaults(
  defineProps<{
    loop?: boolean
    /** The buttons and dots are the agent's: no site look, the slots show. */
    unstyled?: boolean
    items?: CompositionComponentItem[]
  }>(),
  { loop: false, unstyled: false, items: () => [] },
)

const slots = useSlots()
const isEditing = inject(INJECT_IS_EDITING, false)
const texts = useMechanicTexts()
const track = useTemplateRef('track')
const id = useId()

const index = ref(0)
const current = computed(() =>
  Math.min(index.value, Math.max(props.items.length - 1, 0)),
)

/**
 * On the page, whether the first and the last slide are fully in view: with
 * several slides per view, or a peek, the most visible one never reaches the
 * last index.
 */
const atStart = ref(true)
const atEnd = ref(props.items.length <= 1)

function isAtEnd(direction: 1 | -1): boolean {
  if (isEditing) {
    return direction < 0
      ? current.value === 0
      : current.value >= props.items.length - 1
  }
  return direction < 0 ? atStart.value : atEnd.value
}

/** Without `loop`, the button at an end does nothing. */
function isBlocked(direction: 1 | -1): boolean {
  return !props.loop && isAtEnd(direction)
}

function stateOf(i: number) {
  return i === current.value ? 'active' : 'inactive'
}

function isHidden(i: number) {
  return isEditing && i !== current.value
}

function dotId(i: number) {
  return `${id}-dot-${i}`
}

/** Shows a slide: sets the index while editing, scrolls the track on the page. */
function show(target: number) {
  if (isEditing) {
    index.value = target
    return
  }
  const element = track.value
  const slide = element?.children[target]
  if (!element || !(slide instanceof HTMLElement)) return
  // Relative, from the rectangles: safe from right to left, where scrollLeft
  // is negative. The snapping then aligns it as the agent's CSS says.
  const t = element.getBoundingClientRect()
  const s = slide.getBoundingClientRect()
  const rtl = getComputedStyle(element).direction === 'rtl'
  element.scrollBy({
    left: rtl ? s.right - t.right : s.left - t.left,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth',
  })
}

// While editing, the slide of a block selected elsewhere.
onReveal((element) => {
  const slide = track.value ? holderIndex(track.value.children, element) : -1
  if (slide !== -1) show(slide)
})

function step(direction: 1 | -1) {
  const count = props.items.length
  if (!count || isBlocked(direction)) return
  if (isAtEnd(direction)) {
    show(direction > 0 ? 0 : count - 1)
  } else {
    show(current.value + direction)
  }
}

let observer: IntersectionObserver | null = null

onMounted(() => {
  const element = track.value
  if (isEditing || !element) return
  const ratios: number[] = []
  observer = new IntersectionObserver(
    (entries) => {
      const slides = [...element.children]
      for (const entry of entries) {
        const i = slides.indexOf(entry.target)
        if (i !== -1) ratios[i] = entry.intersectionRatio
      }
      // The most visible slide, the first on a tie. None visible (in a
      // hidden panel): the index stays.
      let best = -1
      let bestRatio = 0
      ratios.forEach((ratio, i) => {
        if (ratio > bestRatio) {
          best = i
          bestRatio = ratio
        }
      })
      if (best === -1) return
      index.value = best
      atStart.value = (ratios[0] ?? 0) >= 0.99
      atEnd.value = (ratios[slides.length - 1] ?? 0) >= 0.99
    },
    { root: element, threshold: [0, 0.25, 0.5, 0.75, 1] },
  )
  for (const slide of element.children) observer.observe(slide)
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>
