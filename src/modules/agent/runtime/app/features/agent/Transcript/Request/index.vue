<template>
  <div class="p-panel-gap border-b border-b-mono-300 last:border-b-0">
    <div
      class="flex items-center gap-5 text-accent-700 font-bold text-xs uppercase tracking-wider mb-10"
    >
      {{
        $t('aiAgentTranscriptRequest', 'Request @number').replace(
          '@number',
          String(index + 1),
        )
      }}
      <span class="font-normal lowercase text-mono-600">{{ time }}</span>
      <span v-if="purpose" class="font-normal lowercase text-mono-600"
        >({{ purpose }})</span
      >
      <span v-if="verdict.baseline" class="font-normal lowercase text-mono-600"
        >({{ verdict.baseline }})</span
      >
    </div>
    <div class="font-mono text-sm">
      {{
        $t('aiAgentTranscriptMessageCount', 'Messages: @count').replace(
          '@count',
          String(messages),
        )
      }},
      {{ stopReason ?? $t('aiAgentTranscriptNoResponse', 'no response') }}
      <!-- The policy area for which the provider declined the request. -->
      <template v-if="refusalCategory">({{ refusalCategory }})</template>
    </div>
    <div v-if="usage" class="font-mono text-sm">
      {{
        $t(
          'aiAgentTranscriptUsage',
          'in @input, cache write @cacheWrite, cache read @cacheRead, out @output',
        )
          .replace('@input', String(usage.inputTokens))
          .replace('@cacheWrite', String(usage.cacheCreationInputTokens))
          .replace('@cacheRead', String(usage.cacheReadInputTokens))
          .replace('@output', String(usage.outputTokens))
      }}
    </div>
    <ul v-if="verdict.changes.length" class="mt-5 text-sm text-yellow-dark">
      <li v-for="change in verdict.changes" :key="change.part">
        {{ change.part }}: {{ change.detail }}
      </li>
    </ul>
    <div v-else-if="!verdict.baseline" class="mt-5 text-sm text-mono-600">
      {{ $t('aiAgentTranscriptUnchanged', 'Begins with the request before.') }}
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, useBlokkli } from '#imports'
import type { TranscriptRequest } from '#blokkli/agent/shared/types'

const props = defineProps<TranscriptRequest & { index: number }>()

const { $t } = useBlokkli()

const time = computed(() => new Date(props.at).toLocaleTimeString())
</script>

<script lang="ts">
export default {
  name: 'AgentTranscriptRequest',
}
</script>
