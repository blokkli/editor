<template>
  <Teleport to="#bk-canvas-overlay">
    <div
      class="bk absolute top-0 left-0 pointer-events-auto origin-top-left"
      :style="containerStyle"
    >
      <!-- Where the current change is, if its field has no element of its
           own: its block, or what stands for it. First and without input: the
           rectangles of the block's other fields lie inside it. -->
      <div
        v-if="markerRect"
        class="absolute top-0 left-0 rounded pointer-events-none border-4 border-dashed outline-[5px]"
        :class="
          currentSelected
            ? 'border-lime-normal outline-lime-normal/30'
            : 'border-red-normal outline-red-normal/30'
        "
        :style="markerRect"
        data-test="diff-approval-marker"
        :data-test-key="currentKey"
        :data-test-selected="currentSelected"
      />
      <HighlightUnit
        v-for="{ unit, rect } in drawn"
        :key="unit.key"
        :unit
        :rect
        :selected="selected[unit.key] !== false"
        :is-active="currentKey === unit.key"
        :hidden="unit.item.id === editingItemId"
        :can-edit="editableKeys[unit.key]"
        @activate="emit('activate', unit.key)"
        @toggle="emit('toggle', unit.key)"
        @edit="emit('edit')"
      />
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
import { computed, ref, useBlokkli } from '#imports'
import { onBlokkliEvent } from '#blokkli/editor/composables'
import type { ApprovalUnit, HighlightRect } from '../types'
import type { ApprovalOverrides } from '../useApprovalOverrides'
import HighlightUnit from './Unit/index.vue'

/**
 * The changes on the page: a rectangle on every change whose field has an
 * element of its own, and a marker on the block of the current change if its
 * field has none.
 */
const props = defineProps<{
  /** All changes, in the list's order. */
  units: ApprovalUnit[]
  /** The key of the current change. */
  currentKey: string | null
  /** By unit key. Anything but `false` is accepted. */
  selected: Record<string, boolean>
  /** Resolves each item's elements. */
  overrides: ApprovalOverrides
  /** Whether a change's field can be edited by hand, by unit key. */
  editableKeys: Record<string, boolean>
  /** The item currently open in the manual-edit overlay, if any. */
  editingItemId: number | null
}>()

const emit = defineEmits<{
  /**
   * `activate`: a click on a change's rectangle, which is to be the current
   * one. `toggle`: what is decided about it is to be the opposite.
   */
  (e: 'activate' | 'toggle', key: string): void
  (e: 'edit'): void
}>()

const { ui } = useBlokkli()

const containerStyle = computed(() => {
  const offset = ui.artboardOffset.value
  return {
    width: ui.artboardSize.value.width + 'px',
    height: ui.artboardSize.value.height + 'px',
    transform: `translate(${offset.x}px, ${offset.y}px) scale(${ui.artboardScale.value})`,
  }
})

/** Where each change is on the page, for those that have an element. */
const rects = ref<Record<string, HighlightRect>>({})

/** The changes with a rectangle: the others have no place of their own. */
const drawn = computed<{ unit: ApprovalUnit; rect: HighlightRect }[]>(() =>
  props.units.flatMap((unit) => {
    const rect = rects.value[unit.key]
    return rect ? [{ unit, rect }] : []
  }),
)

function computeRect(el: HTMLElement): HighlightRect {
  const r = ui.getAbsoluteElementRect(el)
  const pad = 5
  return {
    width: r.width + pad * 2 + 'px',
    height: r.height + pad * 2 + 'px',
    transform: `translate(${r.x - pad}px, ${r.y - pad}px)`,
  }
}

/**
 * The element of a change: its field's own, or its chunk's in it. Never looked
 * for in what stands in for a field without an element (its block, the page's
 * root): chunk ids are per field, so another field's chunk would be found
 * there.
 */
function unitElement(unit: ApprovalUnit): HTMLElement | null {
  const fieldElement = props.overrides.fieldElement(unit.item.id)
  if (!fieldElement || unit.kind !== 'segment') {
    return fieldElement
  }
  return fieldElement.querySelector<HTMLElement>(
    `[data-chunk-index="${CSS.escape(unit.segment.id)}"]`,
  )
}

const currentUnit = computed<ApprovalUnit | null>(
  () => props.units.find((unit) => unit.key === props.currentKey) ?? null,
)

const currentSelected = computed<boolean>(
  () => !!props.currentKey && props.selected[props.currentKey] !== false,
)

/** Counts the measurements: what is read from the page isn't reactive. */
const measured = ref(0)

const markerRect = computed<HighlightRect | null>(() => {
  // Measured anew with the rectangles: the preview of a field that a prop
  // shows changes its block's size.
  void measured.value
  const unit = currentUnit.value
  if (!unit || unit.item.id === props.editingItemId) {
    return null
  }
  const element = props.overrides.standInElement(unit.item.id)
  return element ? computeRect(element) : null
})

function updateRects() {
  const next: Record<string, HighlightRect> = {}
  for (const unit of props.units) {
    const element = unitElement(unit)
    if (element) {
      next[unit.key] = computeRect(element)
    }
  }
  rects.value = next
  measured.value++
}

updateRects()

defineExpose({ updateRects })

let lastFullUpdate = 0

onBlokkliEvent('animationFrame', (ctx) => {
  if (props.editingItemId !== null) return
  // Refresh every 1s to track viewport changes. Chunk rectangles are excluded:
  // querying N chunk elements per second adds up and they barely drift on their
  // own — they get recomputed on every toggle anyway. The marker is included:
  // its block's preview goes through a reactive prop whose relayout can land
  // after the toggle's own measurement.
  if (ctx.time - lastFullUpdate <= 1000) return
  lastFullUpdate = ctx.time

  const next: Record<string, HighlightRect> = {}
  for (const unit of props.units) {
    if (unit.kind === 'segment') {
      // As it was measured.
      const rect = rects.value[unit.key]
      if (rect) {
        next[unit.key] = rect
      }
      continue
    }
    const element = unitElement(unit)
    if (element) {
      next[unit.key] = computeRect(element)
    }
  }
  rects.value = next
  measured.value++
})
</script>
