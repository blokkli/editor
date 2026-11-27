<template>
  <span ref="root" :style>{{ text }}</span>
</template>

<script setup lang="ts">
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
} from '#imports'
import {
  INJECT_IS_EDITING,
  INJECT_PROVIDER_CONTEXT,
} from '#blokkli/helpers/injections'

// Renders in the browser only, as <ClientOnly> does: the server and the first
// render in the browser show the final number, hidden, which holds its space.
// Rendered on the server, the number would jump from its end back to `from` at
// hydration.

const props = defineProps<{
  to: number
  from: number
  /** A CSS time: `1.5s`, `800ms`. */
  duration: string
}>()

const isEditing = inject(INJECT_IS_EDITING, false)
const provider = inject(INJECT_PROVIDER_CONTEXT, null)
const root = useTemplateRef('root')

/** As many decimals as `to` has: `2.5` counts in tenths. */
const decimals = (String(props.to).split('.')[1] ?? '').length

/**
 * In the page's language. Without one, the server and the browser would each
 * format in their own.
 */
const format = computed(() => {
  const options = {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }
  try {
    return new Intl.NumberFormat(provider?.value.language || 'en', options)
  } catch {
    return new Intl.NumberFormat('en', options)
  }
})

const mounted = ref(false)
const current = ref(props.to)
const progress = ref(1)

const text = computed(() => format.value.format(current.value))
const style = computed(() =>
  mounted.value
    ? { '--progress': String(progress.value) }
    : { visibility: 'hidden' as const },
)

function toMilliseconds(time: string): number {
  const value = parseFloat(time)
  if (!Number.isFinite(value)) return 0
  return time.endsWith('ms') ? value : value * 1000
}

let observer: IntersectionObserver | null = null
let frame = 0

function count() {
  const duration = toMilliseconds(props.duration)
  const start = performance.now()
  const step = (now: number) => {
    const t = duration > 0 ? Math.min((now - start) / duration, 1) : 1
    // Ease out: fast at first, slowing down to the end.
    const eased = 1 - (1 - t) ** 3
    progress.value = eased
    current.value = Number(
      (props.from + (props.to - props.from) * eased).toFixed(decimals),
    )
    if (t < 1) frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
}

onMounted(() => {
  // While editing and under reduced motion: the number at once.
  if (
    isEditing ||
    !root.value ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    mounted.value = true
    return
  }
  current.value = props.from
  progress.value = 0
  mounted.value = true
  // Counts when it comes into view; at once when it's in view already.
  observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    observer?.disconnect()
    observer = null
    count()
  })
  observer.observe(root.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
})
</script>
