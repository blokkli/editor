<template>
  <span>
    <button
      v-blokkli-clickable
      type="button"
      data-part="trigger"
      :data-state="state"
      v-bind="triggerAttrs"
      @click="onTriggerClick"
    >
      <slot name="trigger"><TextSpan :text="label" /></slot>
    </button>
    <span
      :id="popoverId"
      ref="popover"
      data-part="popover"
      :data-state="state"
      v-bind="popoverAttrs"
      @toggle="onToggle"
    >
      <slot />
    </span>
  </span>
</template>

<script setup lang="ts">
import {
  computed,
  inject,
  onMounted,
  ref,
  useId,
  useTemplateRef,
} from '#imports'
import { INJECT_IS_EDITING } from '#blokkli/helpers/injections'
import { KEEPS_SELECTION_ATTRIBUTE } from '#blokkli/helpers/directiveEntity'
import { editingPopoverStyle } from '../../../../mechanics/overlay'
import { onSelection } from '../../../../mechanics/reveal'
import type { CompositionText } from '../../../../types'
import TextSpan from '../../../../components/TextSpan'

// A popover: the native `popover` attribute, opened by its trigger
// (`popovertarget`), so it works before hydration. Light dismiss, Esc, one
// open at a time. It's in the top layer, out of the composition's
// containment, and anchored to its trigger by a name of its own: implicit
// anchors aren't in every browser yet. While editing, it opens below its
// trigger as well, out of the flow but not in the top layer. The trigger
// toggles it, and it follows the selection.

defineProps<{ label?: CompositionText }>()

const isEditing = inject(INJECT_IS_EDITING, false)
const popover = useTemplateRef('popover')
const id = useId()
const popoverId = `${id}-popover`
const anchor = `--bkc-${id}`

const isOpen = ref(false)
const state = computed(() => (isOpen.value ? 'open' : 'closed'))

const triggerAttrs = computed(() =>
  isEditing
    ? { style: { 'anchor-name': anchor } }
    : { popovertarget: popoverId, style: { 'anchor-name': anchor } },
)

// While editing, a click on its own markup keeps the selection.
const popoverAttrs = computed(() =>
  isEditing
    ? {
        style: editingPopoverStyle(anchor),
        [KEEPS_SELECTION_ATTRIBUTE]: isOpen.value ? '' : undefined,
      }
    : { popover: 'auto', style: { 'position-anchor': anchor } },
)

function onTriggerClick() {
  if (isEditing) isOpen.value = !isOpen.value
}

// While editing, open while a block in it is selected: selected elsewhere, it
// opens, and selecting anything outside it (or nothing) closes it.
onSelection((selected) => {
  const el = popover.value
  isOpen.value = !!el && selected.some((block) => el.contains(block))
})

function onToggle(event: Event) {
  isOpen.value = (event as ToggleEvent).newState === 'open'
}

onMounted(() => {
  // Opened before hydration: the toggle event came before the listener.
  if (isEditing) return
  try {
    if (popover.value?.matches(':popover-open')) isOpen.value = true
  } catch {
    // A browser without popovers.
  }
})
</script>
