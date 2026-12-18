<template>
  <div class="p-panel-gap border-b border-b-mono-300 last:border-b-0">
    <div
      class="flex items-center gap-5 text-accent-700 font-bold text-xs uppercase tracking-wider mb-10"
    >
      Request {{ index + 1 }}
      <span class="font-normal lowercase text-mono-600">{{ time }}</span>
      <span v-if="purpose" class="font-normal lowercase text-mono-600"
        >({{ purpose }})</span
      >
      <span v-if="verdict.baseline" class="font-normal lowercase text-mono-600"
        >({{ verdict.baseline }})</span
      >
    </div>
    <div class="font-mono text-sm">
      {{ messages }} messages, {{ stopReason ?? 'no response' }}
    </div>
    <div v-if="usage" class="font-mono text-sm">
      in {{ usage.inputTokens }}, cache write
      {{ usage.cacheCreationInputTokens }}, cache read
      {{ usage.cacheReadInputTokens }}, out {{ usage.outputTokens }}
    </div>
    <ul v-if="verdict.changes.length" class="mt-5 text-sm text-yellow-dark">
      <li v-for="change in verdict.changes" :key="change.part">
        {{ change.part }}: {{ change.detail }}
      </li>
    </ul>
    <div v-else-if="!verdict.baseline" class="mt-5 text-sm text-mono-600">
      Begins with the request before.
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from '#imports'
import type { TranscriptRequest } from '#blokkli/agent/shared/types'

const props = defineProps<TranscriptRequest & { index: number }>()

const time = computed(() => new Date(props.at).toLocaleTimeString())
</script>

<script lang="ts">
export default {
  name: 'AgentTranscriptRequest',
}
</script>
