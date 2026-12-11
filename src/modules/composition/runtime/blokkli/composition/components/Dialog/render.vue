<template>
  <div>
    <button
      :id="triggerId"
      ref="trigger"
      v-blokkli-clickable
      type="button"
      data-part="trigger"
      aria-haspopup="dialog"
      :data-state="state"
      @click="onTriggerClick"
    >
      <slot name="trigger"><TextSpan :text="label" /></slot>
    </button>
    <div
      v-if="isEditing && isOpen"
      v-blokkli-clickable
      aria-hidden="true"
      :style="EDITING_BACKDROP_STYLE"
      @click="close"
    />
    <dialog
      ref="dialog"
      v-bind="editingAttrs"
      data-part="dialog"
      :data-bkc-control="unstyled ? undefined : 'dialog'"
      :data-state="state"
      :aria-labelledby="triggerId"
      @close="onClose"
      @pointerdown="onPointerdown"
      @click="onClick"
    >
      <button
        v-blokkli-clickable
        type="button"
        data-part="close"
        :data-bkc-control="unstyled ? undefined : 'close'"
        :aria-label="!unstyled || slots.close ? texts.close : undefined"
        @click="close"
      >
        <slot v-if="unstyled" name="close">{{ texts.close }}</slot>
        <ControlIcon v-else control="close" />
      </button>
      <slot />
    </dialog>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  inject,
  ref,
  useId,
  useSlots,
  useTemplateRef,
} from '#imports'
import { INJECT_IS_EDITING } from '#blokkli/helpers/injections'
import { KEEPS_SELECTION_ATTRIBUTE } from '#blokkli/helpers/directiveEntity'
import { useMechanicTexts } from '../../../../mechanics/useMechanicTexts'
import {
  EDITING_BACKDROP_STYLE,
  EDITING_DIALOG_STYLE,
  useHeldInFrame,
} from '../../../../mechanics/overlay'
import { onSelection } from '../../../../mechanics/reveal'
import ControlIcon from '../../../../mechanics/ControlIcon'
import type { CompositionText } from '../../../../types'
import TextSpan from '../../../../components/TextSpan'

// A modal dialog: a native <dialog>, opened with showModal() on a click on its
// trigger, never on its own. It's in the top layer, out of the composition's
// containment. Esc, the close button and a click on the backdrop close it.
// While editing, a modal would cover the editor: the dialog opens over the
// composition only, out of its flow. Its trigger toggles it, a click on its
// backdrop closes it, and it follows the selection.

defineProps<{
  label?: CompositionText
  /** The close button and the backdrop are the agent's: no site look. */
  unstyled?: boolean
}>()

const slots = useSlots()
const isEditing = inject(INJECT_IS_EDITING, false)
const texts = useMechanicTexts()
const trigger = useTemplateRef('trigger')
const dialog = useTemplateRef('dialog')
const triggerId = `${useId()}-trigger`

const isOpen = ref(false)
const state = computed(() => (isOpen.value ? 'open' : 'closed'))

/**
 * While editing, open without the top layer, over the composition. A click on
 * its own markup keeps the selection, as one inside it doesn't close it on the
 * page.
 */
const editingAttrs = computed(() =>
  isEditing
    ? {
        open: isOpen.value,
        style: EDITING_DIALOG_STYLE,
        [KEEPS_SELECTION_ATTRIBUTE]: isOpen.value ? '' : undefined,
      }
    : {},
)

// While editing, the composition grows to hold it while it's open.
useHeldInFrame(dialog)

// While editing, open while a block in it is selected: selected elsewhere, it
// opens, and selecting anything outside it (or nothing) closes it.
onSelection((selected) => {
  const el = dialog.value
  isOpen.value = !!el && selected.some((block) => el.contains(block))
})

function onTriggerClick() {
  if (isEditing) {
    isOpen.value = !isOpen.value
    return
  }
  const el = dialog.value
  if (!el || el.open) return
  el.showModal()
  isOpen.value = true
}

function close() {
  if (isEditing) {
    isOpen.value = false
    return
  }
  dialog.value?.close()
}

/**
 * However it closed (Esc too). The browser has given the focus back by now:
 * where the trigger never had it (Safari doesn't focus a clicked button), the
 * trigger gets it.
 */
function onClose() {
  isOpen.value = false
  if (isEditing) return
  const active = document.activeElement
  if (!active || active === document.body) {
    trigger.value?.focus({ preventScroll: true })
  }
}

/** A click on the backdrop: on the dialog itself, outside its box. */
function isOnBackdrop(event: MouseEvent): boolean {
  const el = dialog.value
  if (!el || event.target !== el) return false
  const rect = el.getBoundingClientRect()
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
}

// Only a press and a release both on the backdrop close it: a text selection
// dragged out of the dialog ends with a click on it too.
let pressedOnBackdrop = false

function onPointerdown(event: PointerEvent) {
  pressedOnBackdrop = !isEditing && isOnBackdrop(event)
}

function onClick(event: MouseEvent) {
  if (pressedOnBackdrop && isOnBackdrop(event)) dialog.value?.close()
  pressedOnBackdrop = false
}
</script>
