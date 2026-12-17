<template>
  <div ref="box" data-test="composition-measure-box">
    <CompositionRenderer :value :texts @ready="onShown" />
  </div>
</template>

<script setup lang="ts">
// What the editor measures a composition in, on the page in its measuring
// mode: the composition as a visitor sees it, in a box whose width the editor
// sets for each sample.
import { useTemplateRef } from '#imports'
import CompositionRenderer from '../../components/CompositionRenderer/index.vue'
import type { CompositionTextValue } from '../../components/CompositionNodes/texts'

defineProps<{
  /** The stored value: the compiled composition and its signature. */
  value: unknown
  /** Its texts in the page's language, as the renderer takes them. */
  texts?: Array<CompositionTextValue & { key: string }> | null
}>()

const emit = defineEmits<{
  (e: 'ready', el: HTMLElement): void
}>()

const box = useTemplateRef('box')

// Shown with its CSS: the site's fonts decide the widths too.
async function onShown() {
  await document.fonts.ready
  if (box.value) emit('ready', box.value)
}
</script>
