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
      <slot name="trigger">{{ label }}</slot>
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
import { EDITING_BOX_STYLE } from '../../../../mechanics/overlay'

// A popover: the native `popover` attribute, opened by its trigger
// (`popovertarget`), so it works before hydration. Light dismiss, Esc, one
// open at a time. It's in the top layer, out of the composition's
// containment, and anchored to its trigger by a name of its own: implicit
// anchors aren't in every browser yet. While editing, it shows inline after
// its trigger, which toggles it.

defineProps<{ label?: string }>()

const isEditing = inject(INJECT_IS_EDITING, false)
const popover = useTemplateRef('popover')
const id = useId()
const popoverId = `${id}-popover`
const anchor = `--bkc-${id}`

const isOpen = ref(false)
const state = computed(() => (isOpen.value ? 'open' : 'closed'))

const triggerAttrs = computed(() =>
  isEditing
    ? {}
    : { popovertarget: popoverId, style: { 'anchor-name': anchor } },
)

const popoverAttrs = computed(() =>
  isEditing
    ? { style: EDITING_BOX_STYLE }
    : { popover: 'auto', style: { 'position-anchor': anchor } },
)

function onTriggerClick() {
  if (isEditing) isOpen.value = !isOpen.value
}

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
