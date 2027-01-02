<template>
  <!-- The box at the bottom of the panel, at a sidebar's width without the
  panel's padding: the plan sits in it above the input. -->
  <div
    class="mx-auto max-w-full overflow-hidden rounded border border-mono-300 bg-white shadow-md-even"
    :class="narrow ? 'w-[260px]' : 'w-[380px]'"
  >
    <AgentInput
      model-value=""
      :attachments="[]"
      is-processing
      is-ready
      has-conversation
      has-active-plan
      :plan-awaits-answer
      :is-attaching="false"
      :takes-images="false"
      :has-pending-approval="false"
      :usage-turns="[]"
    >
      <slot />
    </AgentInput>
  </div>
</template>

<script lang="ts" setup>
import AgentInput from '../Input/index.vue'

defineProps<{
  /** The narrowest sidebar (280px) in place of a usual one (400px). */
  narrow?: boolean
  /** The agent waits for the plan's answer: the input's row isn't shown. */
  planAwaitsAnswer?: boolean
}>()
</script>
