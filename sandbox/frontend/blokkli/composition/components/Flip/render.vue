<template>
  <div>
    <div
      ref="front"
      data-part="panel"
      data-side="front"
      :data-state="side === 'front' ? 'active' : 'inactive'"
    >
      <slot name="front" />
    </div>
    <div
      ref="back"
      data-part="panel"
      data-side="back"
      :data-state="side === 'back' ? 'active' : 'inactive'"
    >
      <slot name="back" />
    </div>
    <button
      v-blokkli-clickable
      type="button"
      data-part="trigger"
      :aria-pressed="side === 'back'"
      @click="side = side === 'front' ? 'back' : 'front'"
    >
      <slot name="trigger"><TextSpan :text="label" /></slot>
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, useTemplateRef } from '#imports'
import { holderIndex, onReveal } from '#blokkli/composition/mechanics'
import { TextSpan } from '#blokkli/composition/components'
import type { CompositionText } from '#blokkli/composition/types'

// Two faces, one at a time. The faces are panels: the module's rule hides the
// inactive one, and the composition's CSS can show it again to turn the card.

defineProps<{
  label?: CompositionText
}>()

const side = ref<'front' | 'back'>('front')
const front = useTemplateRef('front')
const back = useTemplateRef('back')

// While editing, a block selected on the hidden face (in the structure panel,
// by search) turns the card to it.
onReveal((element) => {
  if (!front.value || !back.value) return
  const index = holderIndex([front.value, back.value], element)
  if (index !== -1) side.value = index === 0 ? 'front' : 'back'
})
</script>
