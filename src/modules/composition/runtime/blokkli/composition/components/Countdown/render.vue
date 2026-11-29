<template>
  <span
    data-part="countdown"
    role="timer"
    :data-state="mounted ? (ended ? 'ended' : 'running') : undefined"
    :style
  >
    <slot v-if="mounted && ended && slots.ended" name="ended" />
    <template v-else>
      <template v-for="(unit, i) in units" :key="unit.name">
        <template v-if="i > 0">{{ ' ' }}</template>
        <span
          :data-part="unit.name"
          :data-state="unit.zero ? 'zero' : undefined"
        >
          <template v-for="(part, j) in unit.parts" :key="j">
            <span
              v-if="part.type === 'number'"
              data-part="number"
              :aria-hidden="unit.spoken ? 'true' : undefined"
              >{{ part.value }}</span
            >
            <span v-else-if="part.type === 'unit'" data-part="unit">{{
              part.value
            }}</span>
            <template v-else>{{ part.value }}</template>
          </template>
          <span v-if="unit.spoken" data-bkc-spoken>{{ unit.spoken }}</span>
        </span>
      </template>
    </template>
  </span>
</template>

<script setup lang="ts">
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  useSlots,
  watch,
} from '#imports'
import { INJECT_PROVIDER_CONTEXT } from '#blokkli/helpers/injections'
import { useCompositionAdapter } from '../../../../composables/useCompositionAdapter'
import {
  isTimeZone,
  parseDateTime,
  toInstant,
} from '../../../../shared/datetime'

// Renders in the browser only, as CountTo does: the server and the first
// render in the browser show the units at zero, hidden, which holds their
// space; the time left would differ between the two, and a cached page would
// show it stale. It ticks while editing too.

type UnitName = 'days' | 'hours' | 'minutes' | 'seconds'

const props = withDefaults(
  defineProps<{
    to: string
    smallest?: UnitName
    labels?: 'long' | 'short' | 'none'
  }>(),
  { smallest: 'seconds', labels: 'long' },
)

const slots = useSlots()
const provider = inject(INJECT_PROVIDER_CONTEXT, null)
const adapter = useCompositionAdapter()

const UNITS = [
  { name: 'days', unit: 'day', ms: 86_400_000 },
  { name: 'hours', unit: 'hour', ms: 3_600_000 },
  { name: 'minutes', unit: 'minute', ms: 60_000 },
  { name: 'seconds', unit: 'second', ms: 1000 },
] as const

type Unit = (typeof UNITS)[number]

/** From days down to the smallest. */
const shown = computed<Unit[]>(() => {
  const end = UNITS.findIndex((u) => u.name === props.smallest)
  return UNITS.slice(0, end === -1 ? UNITS.length : end + 1)
})

const smallestMs = computed(() => shown.value[shown.value.length - 1]!.ms)

/** The moment, in the site's time zone; NaN for a date that doesn't parse. */
const instant = computed(() => {
  const fields = parseDateTime(props.to)
  if (!fields) return NaN
  const zone = adapter.timeZone
  if (import.meta.dev && zone && !isTimeZone(zone)) warnTimeZone(zone)
  return toInstant(fields, zone)
})

const mounted = ref(false)
/** Milliseconds left; 0 until mounted. */
const left = ref(0)

const ended = computed(() => mounted.value && left.value <= 0)

/**
 * Each unit's number: the time left rounded up to the smallest unit, so it
 * reads zero only at the end, then split; days hold the rest.
 */
const values = computed(() => {
  const unit = smallestMs.value
  let rest = Math.max(0, Math.ceil(left.value / unit)) * unit
  return shown.value.map((u) => {
    const n = Math.floor(rest / u.ms)
    rest -= n * u.ms
    return n
  })
})

const language = provider?.value.language || 'en'

function numberFormat(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(language, options)
  } catch {
    return new Intl.NumberFormat('en', options)
  }
}

type Part = { type: 'number' | 'unit' | 'text'; value: string }

const NUMBER_PARTS = new Set(['integer', 'group', 'minusSign'])

/** The formatter's parts in their order, the number's pieces in one. */
function toParts(parts: Intl.NumberFormatPart[]): Part[] {
  const result: Part[] = []
  for (const part of parts) {
    const type =
      part.type === 'unit'
        ? 'unit'
        : NUMBER_PARTS.has(part.type)
          ? 'number'
          : 'text'
    const last = result[result.length - 1]
    if (last && last.type === type && type !== 'unit') {
      last.value += part.value
    } else {
      result.push({ type, value: part.value })
    }
  }
  return result
}

const formats = computed(() =>
  shown.value.map((u) => ({
    // "3 Tage", "3 Tg.": the language's name, in its plural.
    unit: numberFormat({
      style: 'unit',
      unit: u.unit,
      unitDisplay: props.labels === 'short' ? 'short' : 'long',
    }),
    padded: numberFormat({ minimumIntegerDigits: 2 }),
  })),
)

const units = computed(() => {
  let leading = true
  return shown.value.map((u, i) => {
    const n = values.value[i]!
    const format = formats.value[i]!
    leading = leading && n === 0
    // Never the smallest: at the end, the number stays.
    const zero = mounted.value && leading && i < shown.value.length - 1
    if (props.labels === 'none') {
      // "03" to see, "3 Tage" to hear.
      return {
        name: u.name,
        zero,
        parts: toParts(format.padded.formatToParts(n)).filter(
          (p) => p.type === 'number',
        ),
        spoken: format.unit.format(n),
      }
    }
    return {
      name: u.name,
      zero,
      parts: toParts(format.unit.formatToParts(n)),
      spoken: '',
    }
  })
})

const style = computed(() => {
  if (!mounted.value) return { visibility: 'hidden' as const }
  const result: Record<string, string> = {}
  shown.value.forEach((u, i) => {
    result[`--${u.name}`] = String(values.value[i])
  })
  return result
})

let timer: ReturnType<typeof setTimeout> | undefined

/** The time left now, and a tick when the shown number next changes. */
function update() {
  clearTimeout(timer)
  const value = instant.value - Date.now()
  left.value = Number.isFinite(value) ? Math.max(value, 0) : 0
  if (left.value <= 0) return
  const unit = smallestMs.value
  // A few milliseconds late: a tick that comes early only schedules another.
  timer = setTimeout(update, (left.value % unit || unit) + 5)
}

function onVisibilityChange() {
  if (!document.hidden) update()
}

// A new `to` or `smallest` from an edit: computed and scheduled anew.
watch([instant, smallestMs], () => {
  if (mounted.value) update()
})

onMounted(() => {
  mounted.value = true
  update()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<script lang="ts">
const warnedZones = new Set<string>()

/** Once per zone: the adapter's zone isn't one the browser knows. */
function warnTimeZone(zone: string) {
  if (warnedZones.has(zone)) return
  warnedZones.add(zone)
  console.warn(
    `blökkli: the composition adapter's timeZone "${zone}" isn't a time zone this browser knows, so dates without an offset are the visitor's.`,
  )
}
</script>
