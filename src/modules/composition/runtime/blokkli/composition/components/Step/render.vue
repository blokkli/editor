<template>
  <div ref="el" data-part="step" :data-state="state">
    <slot />
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  useTemplateRef,
} from '#imports'
import { INJECT_STEPS } from '../../../../mechanics/steps'
import type { StepEntry } from '../../../../mechanics/steps'

// One passage of a <Steps>: active while it's the one at the line. Its index
// comes from the renderer, so the server renders the first state.

const props = defineProps<{
  /** From the renderer: its place among the steps of its <Steps>. */
  index?: number
}>()

const steps = inject(INJECT_STEPS, null)
const el = useTemplateRef('el')

const state = computed(() => {
  if (!steps || props.index === undefined) return undefined
  return steps.active.value === props.index ? 'active' : 'inactive'
})

let entry: StepEntry | null = null

onMounted(() => {
  if (!steps || !el.value) return
  entry = { index: () => props.index, el: el.value }
  steps.register(entry)
})

onBeforeUnmount(() => {
  if (steps && entry) steps.unregister(entry)
})
</script>
