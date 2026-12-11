<template>
  <Renderer
    v-if="isVisible"
    :key="animation.renderKey.value"
    :blocks="selection.items.value"
    :uuids="selection.uuids.value"
    :has-host-selected="selection.hasHostSelected.value"
  />

  <SelectionAddButtons
    v-if="state.editMode.value === 'editing'"
    :items="selection.items.value"
  />
</template>

<script lang="ts" setup>
import {
  calculateIntersection,
  getBounds,
  intersects,
  isDoubleClick,
  isInsideRect,
} from '#blokkli/editor/helpers/geometry'
import type { TimedClick } from '#blokkli/editor/helpers/geometry'
import { modulo } from '#blokkli/editor/helpers/math'
import {
  computed,
  useBlokkli,
  defineBlokkliFeature,
  ref,
  watch,
  defineAsyncComponent,
} from '#imports'
import { itemEntityType } from '#blokkli-build/config'
import {
  defineItemDropdownAction,
  defineRenderer,
  onBlokkliEvent,
} from '#blokkli/editor/composables'
import { CLICKABLE_ATTRIBUTE } from '#blokkli/helpers/directiveEntity'
import type { Rectangle } from '#blokkli/editor/types/geometry'
import type { RenderedFieldListItem } from '#blokkli/editor/types/field'

const Renderer = defineAsyncComponent(() => import('./Renderer/index.vue'))
const SelectionAddButtons = defineAsyncComponent(
  () => import('./AddButtons/index.vue'),
)

defineBlokkliFeature({
  id: 'selection',
  icon: 'bk_mdi_select',
  label: 'Selection',
  description:
    'Renders an overlay that highlights the selected blocks, and passes clicks on their v-blokkli-clickable elements to them (a double click on an editable in one opens it).',
})

const {
  selection,
  ui,
  eventBus,
  animation,
  dom,
  tour,
  $t,
  types,
  state,
  blocks,
  permissions,
  keyboard,
  directive,
} = useBlokkli()

/**
 * The `v-blokkli-clickable` element under the point, in a selected block: the
 * first click selects the block, as for any. Found by its rectangle: while
 * editing, the page takes no pointer events. The point must be inside the
 * block's own rectangle too, since a clickable clipped by an `overflow` keeps
 * its full one. Where a host places blocks with its own markup, one can lie
 * on another (an open dialog's backdrop over the composition's buttons, the
 * dialog's text over the backdrop): the one the browser shows, or none.
 */
function clickableAt(x: number, y: number): HTMLElement | null {
  for (const uuid of selection.uuids.value) {
    const element = dom.registeredBlocks.value[uuid]
    if (!element || !isInsideRect(x, y, element.getBoundingClientRect())) {
      continue
    }
    const under: HTMLElement[] = []
    for (const candidate of element.querySelectorAll<HTMLElement>(
      `[${CLICKABLE_ATTRIBUTE}]:not(:disabled)`,
    )) {
      // A nested block's clickables wait for that block to be selected; a
      // link would take the editor away.
      if (
        candidate.closest('[data-bk-uuid]')?.getAttribute('data-bk-uuid') !==
          uuid ||
        candidate.closest('a[href]')
      ) {
        continue
      }
      if (isInsideRect(x, y, candidate.getBoundingClientRect())) {
        under.push(candidate)
      }
    }
    if (!under.length) continue
    const shown = dom.getShownElementAt(under, x, y)
    if (shown) return shown
    // Elsewhere the last: the inner one of nested clickables, and the one on
    // top.
    if (shown === undefined) return under[under.length - 1]!
  }
  return null
}

/** The text of a block under the point that the user may edit, and its element. */
function editableAt(x: number, y: number) {
  const field = directive.getEditableAtPoint(x, y)
  if (
    !field ||
    field.type !== itemEntityType ||
    !permissions.canEditFieldValue(field, field.fieldName)
  ) {
    return null
  }
  const element = directive.findEditableElement(field.fieldName, field)
  return element ? { field, element } : null
}

/**
 * The last click on a text, also the one that selected its block: a second one
 * there makes a double click.
 */
let lastTextClick: (TimedClick & { key: string }) | null = null

// The cursor asks every frame: the answer only changes when the pointer, the
// artboard or the selection does.
let cursorCache: { key: string; pointer: boolean } | null = null

// The canvas takes every click. A renderer that draws nothing claims the
// clicks on clickables of selected blocks, before the canvas selects or counts
// a double click: only the element gets them. With Ctrl or Shift, the canvas
// selects as usual. Every edit mode: it only changes what's visible.
void defineRenderer('clickables', {
  // Above the hover's `grab`, below the add buttons.
  zIndex: 500,
  collector: () => null,
  render: () => {},
  enabled: () =>
    !selection.isDragging.value &&
    !selection.isMultiSelecting.value &&
    !selection.activeFieldLabel.value,
  cursor: () => {
    const { x, y } = animation.getMouseCoords()
    const offset = ui.artboardOffset.value
    const key = [x, y, offset.x, offset.y, ...selection.uuids.value].join(':')
    if (cursorCache?.key !== key) {
      cursorCache = { key, pointer: !!clickableAt(x, y) }
    }
    return cursorCache.pointer ? 'pointer' : null
  },
  onClick: ({ mouse }) => {
    if (keyboard.isPressingControl.value || keyboard.isPressingShift.value) {
      return false
    }
    const click = { x: mouse.x, y: mouse.y, time: Date.now() }
    const previous = lastTextClick
    const editable = editableAt(mouse.x, mouse.y)
    lastTextClick = editable ? { ...click, key: editable.field.key } : null
    const clickable = clickableAt(mouse.x, mouse.y)
    if (!clickable) return false
    // A double click on a text in it edits the text. The first click selects
    // the block or is the element's (the tab shows); the second opens the
    // text instead of clicking again, which would close what the first opened.
    if (
      editable &&
      clickable.contains(editable.element) &&
      previous?.key === editable.field.key &&
      isDoubleClick(previous, click)
    ) {
      lastTextClick = null
      eventBus.emit('editable:open', {
        fieldName: editable.field.fieldName,
        uuid: editable.field.uuid,
      })
      return true
    }
    clickable.click()
    return true
  },
})

const originatesFromTextInput = (e: Event): boolean =>
  e.target instanceof HTMLInputElement ||
  e.target instanceof HTMLTextAreaElement

// The order of the blocks for Tab. It changes with the state, and when blocks
// render or go, e.g. when a field in proxy mode shows another block.
let selectionOrder: { settleKey: number; uuids: string[] } | null = null

onBlokkliEvent('state:reloaded', () => {
  selectionOrder = null
})

function getSelectionOrder(): string[] {
  const settleKey = dom.settleKey.value
  if (!selectionOrder || selectionOrder.settleKey !== settleKey) {
    selectionOrder = { settleKey, uuids: dom.getBlockOrder() }
  }
  return selectionOrder.uuids
}

const selectedBundle = computed<string | null>(() => {
  if (selection.bundles.value.length === 1) {
    return selection.bundles.value[0] ?? null
  }

  return null
})

const hasSelectedOnce = ref(false)

const stop = watch(
  selection.hasAnythingSelected,
  function (hasAnythingSelected) {
    if (hasAnythingSelected) {
      hasSelectedOnce.value = true
    }
    stop()
  },
)

const isVisible = computed(
  () =>
    dom.isReady.value &&
    !selection.isMultiSelecting.value &&
    !selection.activeFieldLabel.value &&
    !selection.isDragging.value &&
    !ui.isAnimating.value &&
    hasSelectedOnce.value &&
    !ui.isApproving.value,
)

/**
 * Find the block that is most visible for the user.
 *
 * Most visible is determined by how much of the block intersects with the
 * padded visible viewport area.
 */
const findMostVisibleBlock = (allowedSet?: Set<string>): string | null => {
  const viewport = ui.visibleViewportPadded.value
  const uuids = dom.getVisibleBlocks()

  let maxIntersection = 0
  let maxY = 9999
  let mostVisibleUuid: string | null = null

  for (let i = 0; i < uuids.length; i++) {
    const uuid = uuids[i]!
    if (allowedSet && !allowedSet.has(uuid)) {
      continue
    }
    const absoluteRect = dom.getBlockRect(uuid)
    if (!absoluteRect) {
      continue
    }

    const rect = ui.getViewportRelativeRect(absoluteRect)

    // The intersection as a value from 0 to 1.
    const intersection = calculateIntersection(rect, viewport)
    if (
      intersection &&
      intersection > maxIntersection &&
      rect.y < maxY &&
      rect.y > 0
    ) {
      mostVisibleUuid = uuid
      maxIntersection = intersection
      maxY = rect.y
    }
  }

  return mostVisibleUuid
}

const getSelectAllUuids = (
  allBlocks: RenderedFieldListItem[],
  currentlySelected: RenderedFieldListItem[],
): string[] => {
  // One or more blocks are selected.
  if (currentlySelected.length >= 1) {
    const selectedHostUuids = currentlySelected.map((block) => block.host.uuid)
    const selectedHostTypes = currentlySelected.map((block) => block.host.type)
    const selectedHostFieldNames = currentlySelected.map(
      (block) => block.host.fieldName,
    )
    const selectedUuids = currentlySelected.map((v) => v.uuid)

    const commonHostUuids = selectedHostUuids.filter(
      (uuid, index, self) => self.indexOf(uuid) === index,
    )
    const commonHostTypes = selectedHostTypes.filter(
      (type, index, self) => self.indexOf(type) === index,
    )
    const commonHostFieldNames = selectedHostFieldNames.filter(
      (fieldName, index, self) => self.indexOf(fieldName) === index,
    )

    // Find all blocks that share the same host.
    const newUuids = allBlocks
      .filter(
        (block) =>
          commonHostUuids.includes(block.host.uuid) &&
          commonHostTypes.includes(block.host.type) &&
          commonHostFieldNames.includes(block.host.fieldName),
      )
      .map((block) => block.uuid)

    const isSame = newUuids.every((uuid) => selectedUuids.includes(uuid))

    if (!isSame) {
      return newUuids
    }
  }

  return allBlocks
    .filter((block) => block.host.type !== itemEntityType)
    .map((block) => block.uuid)
}

/**
 * Determine which blocks to select when the user is clicking on a block with the shift key.
 */
const visuallySelectBlocks = (toggleUuid: string): string[] | undefined => {
  // Where each block is among its siblings: the block that a field in proxy
  // mode shows is where its page is in the band.
  const rects: Record<string, Rectangle | undefined> = {}
  for (const uuid of Object.keys(dom.getBlockRects())) {
    rects[uuid] = dom.getRectInField(uuid)
  }
  const allUuids = Object.keys(rects)
  const selected = selection.uuids.value
  // Nothing selected yet, so we select the new block.
  if (selected.length === 0) {
    return [toggleUuid]
  }

  const singleSelectedBlock =
    selected.length === 1 ? blocks.getBlock(selected[0]!) : null

  const toggleRect = rects[toggleUuid]
  if (!toggleRect) {
    return
  }
  const toggleBlock = blocks.getBlock(toggleUuid)
  if (!toggleBlock) {
    return
  }
  const filter = (encompassingRect: Rectangle): string[] => {
    const candidates: string[] = []
    for (let i = 0; i < allUuids.length; i++) {
      const uuid = allUuids[i]!
      const rect = rects[uuid]
      if (!rect) {
        continue
      }

      if (!intersects(rect, encompassingRect)) {
        continue
      }

      const block = blocks.getBlock(uuid)

      if (!block) {
        continue
      }

      if (
        block.isNested === toggleBlock.isNested ||
        singleSelectedBlock?.isNested === block.isNested
      ) {
        candidates.push(uuid)
      }
    }

    return candidates
  }
  const isToggleSelected = selected.includes(toggleUuid)

  // One block selected.
  if (selected.length === 1) {
    if (isToggleSelected) {
      return []
    }

    const selectedUuid = selected[0]!
    const selectedRect = rects[selectedUuid]
    if (!selectedRect) {
      return
    }
    const encompassingRect = getBounds([selectedRect, toggleRect])
    if (!encompassingRect) {
      return
    }

    return filter(encompassingRect)
  }

  // More than one selected.
  // Find the most upper left element excluding the toggleElement.
  const upperLeftUuid = selected
    .filter((uuid) => (isToggleSelected ? uuid !== toggleUuid : true))
    .reduce((prev, current) => {
      const prevRect = rects[prev]
      const currentRect = rects[current]
      return currentRect &&
        prevRect &&
        prevRect.x <= currentRect.x &&
        prevRect.y <= currentRect.y
        ? prev
        : current
    })

  const upperLeftRect = rects[upperLeftUuid]
  if (!upperLeftRect) {
    return
  }
  const encompassingRect = getBounds([upperLeftRect, toggleRect])
  if (!encompassingRect) {
    return
  }

  return filter(encompassingRect)
}

function selectAllBlocks() {
  eventBus.emit(
    'select:end',
    getSelectAllUuids(blocks.getAllBlocks(), selection.items.value),
  )
}

onBlokkliEvent('select:shiftToggle', (uuid) => {
  const uuids = visuallySelectBlocks(uuid)
  if (uuids) {
    eventBus.emit('select', uuids)
  }
})

function selectBlock(uuid: string) {
  eventBus.emit('select', uuid)
  dom.refreshBlockRect(uuid)
  eventBus.emit('scrollIntoView', { uuid })
}

/**
 * Find the next or previous block.
 *
 * When allowedUuids is provided, only those UUIDs are considered as
 * candidates (still in DOM order from getSelectionOrder).
 *
 * Skips over blocks whose restricted ancestor is already selected,
 * so Tab doesn't get stuck cycling through children of a restricted block.
 */
function selectInList(prev?: boolean, allowedUuids?: string[]) {
  const allUuids = getSelectionOrder()
  const uuids = allowedUuids
    ? (() => {
        const allowed = new Set(allowedUuids)
        return allUuids.filter((uuid) => allowed.has(uuid))
      })()
    : allUuids

  if (!uuids.length) {
    return
  }

  // Use the current selection, or fall back to the most visible block
  // as the starting point for navigation.
  const currentUuid =
    selection.uuids.value[selection.uuids.value.length - 1] ||
    findMostVisibleBlock()

  if (!currentUuid) {
    return
  }

  // Current selection is in the candidate list — navigate within it.
  const currentIndex = uuids.indexOf(currentUuid)
  if (currentIndex !== -1) {
    const delta = prev ? -1 : 1
    const length = uuids.length

    for (let step = 1; step < length; step++) {
      const newIndex = modulo(currentIndex + delta * step, length)
      const candidate = uuids[newIndex]
      if (!candidate) {
        continue
      }
      const resolved = permissions.getRestrictedAncestor(candidate) ?? candidate
      if (resolved !== currentUuid) {
        selectBlock(candidate)
        return
      }
    }
    return
  }

  // A block is selected but it's not in the candidate list.
  // Find the next/prev candidate relative to the current selection in
  // full DOM order.
  const fullIndex = allUuids.indexOf(currentUuid)
  if (fullIndex === -1) {
    return
  }

  const uuidSet = new Set(uuids)
  const delta = prev ? -1 : 1
  for (let step = 1; step < allUuids.length; step++) {
    const idx = modulo(fullIndex + delta * step, allUuids.length)
    const candidate = allUuids[idx]
    if (candidate && uuidSet.has(candidate)) {
      selectBlock(candidate)
      return
    }
  }
}

onBlokkliEvent('select:next', (allowedUuids) => {
  selectInList(false, allowedUuids)
  animation.requestDraw()
})

onBlokkliEvent('select:prev', (allowedUuids) => {
  selectInList(true, allowedUuids)
  animation.requestDraw()
})

onBlokkliEvent('keyPressed', (e) => {
  if (
    selection.isDragging.value ||
    selection.isMultiSelecting.value ||
    ui.hasDialogOpen.value ||
    ui.hasTooltipOpen.value ||
    ui.hasNestedEditorOpen.value
  ) {
    return
  }
  if (e.code === 'Escape') {
    if (!ui.openTooltip.value) {
      eventBus.emit('select:end', [])
      eventBus.emit('select:host:unselect')
    }
  } else if (e.code === 'Tab') {
    if (
      tour.isTouring.value ||
      ui.hasDialogOpen.value ||
      ui.hasNestedEditorOpen.value ||
      ui.isApproving.value
    ) {
      return
    }
    e.originalEvent.preventDefault()

    // No block is selected.
    if (!selection.items.value.length) {
      // Select the most visible block for the user.
      const uuid = findMostVisibleBlock()
      if (uuid) {
        eventBus.emit('select', uuid)
        eventBus.emit('scrollIntoView', { uuid })
      }
      return
    }

    if (e.shift) {
      selectInList(true)
    } else {
      selectInList()
    }
    animation.requestDraw()
  } else if (e.code === 'a' && e.meta) {
    // Regular native CTRL+A behaviour should not be overriden.
    if (originatesFromTextInput(e.originalEvent)) {
      return
    }
    e.originalEvent.preventDefault()
    selectAllBlocks()
  }
})

defineItemDropdownAction(() => {
  if (selectedBundle.value) {
    const label =
      types.getBlockBundleDefinition(selectedBundle.value)?.label ??
      selectedBundle.value
    return {
      id: 'selection-select-all-of-bundle',
      label: $t('selectAllOfBundle', 'Select all "@bundle" blocks').replace(
        '@bundle',
        label,
      ),
      icon: 'bk_mdi_select_all',
      group: 'selection',
      weight: 200,
      callback: () => {
        if (selectedBundle.value) {
          const uuids = state.getAllUuids(selectedBundle.value)
          eventBus.emit('select', uuids)
        }
      },
    }
  }
})

defineItemDropdownAction(() => {
  if (selection.hasHostSelected.value) {
    return {
      id: 'selection-select-all-blocks',
      label: $t('selectAllBlocks', 'Select all blocks'),
      icon: 'bk_mdi_select_all',
      group: 'selection',
      weight: 200,
      callback: selectAllBlocks,
    }
  }
})
</script>

<script lang="ts">
export default {
  name: 'Selection',
}
</script>
