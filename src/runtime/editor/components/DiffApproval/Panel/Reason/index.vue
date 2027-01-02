<template>
  <!-- The component's class goes to its textarea. Enter is a new line. -->
  <FlexTextarea
    v-model="reason"
    v-bind="$attrs"
    :min-height="50"
    :max-height="150"
    textarea-class
    rows="2"
    class="bk-is-small"
    @keydown="onKeydown"
  />
</template>

<script setup lang="ts">
import { FlexTextarea } from '#blokkli/editor/components'

/**
 * The field for the reason of a rejection.
 *
 * Its keys are its own, apart from the ones that leave it: Tab goes on to the
 * next change (with Shift to the one before), Escape only leaves.
 */
defineOptions({
  inheritAttrs: false,
})

const emit = defineEmits<{
  navigate: [direction: 'prev' | 'next']
}>()

const reason = defineModel<string>({ required: true })

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Tab' && e.key !== 'Escape') {
    return
  }
  e.preventDefault()
  if (e.target instanceof HTMLElement) {
    e.target.blur()
  }
  if (e.key === 'Tab') {
    emit('navigate', e.shiftKey ? 'prev' : 'next')
  }
}
</script>
