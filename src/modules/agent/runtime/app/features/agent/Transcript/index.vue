<template>
  <div class="select-text">
    <PanelSection :title="$t('aiAgentTranscriptSystem', 'System Prompts')">
      <template #post-title>
        <Pill :text="transcript.system.length" />
      </template>
      <PanelDetails
        v-for="prompt in transcript.system"
        :key="prompt.id"
        :title="prompt.id"
        :description="prompt.name"
      >
        <pre class="font-mono text-sm whitespace-pre-wrap">{{
          prompt.content
        }}</pre>
      </PanelDetails>
    </PanelSection>

    <PanelSection :title="$t('aiAgentTranscriptTools', 'Tools')">
      <template #post-title>
        <Pill :text="transcript.tools.length" />
      </template>
      <template v-if="transcript.tools.length">
        <PanelDetails
          v-for="tool in transcript.tools"
          :key="tool.name"
          :title="toolTitle(tool)"
          :description="tool.description"
        >
          <pre class="bk-agent-transcript-block">{{
            JSON.stringify(tool.input_schema, null, 2)
          }}</pre>
        </PanelDetails>
      </template>
      <div v-else class="p-panel-gap">
        {{ $t('aiAgentTranscriptNoTools', 'No tools.') }}
      </div>
    </PanelSection>

    <PanelSection :title="$t('aiAgentTranscriptMessages', 'Messages')">
      <template #post-title>
        <Pill :text="transcript.messages.length" />
      </template>
      <template #actions>
        <PanelAction
          :title="
            copiedKey === 'conversation'
              ? $t('aiAgentTranscriptCopied', 'Copied!')
              : $t(
                  'aiAgentTranscriptCopyConversation',
                  'Copy conversation JSON',
                )
          "
          icon="bk_mdi_content_copy"
          @click="copyConversation"
        />
      </template>
      <div>
        <div
          v-for="(message, i) in transcript.messages"
          :key="i"
          class="p-panel-gap border-b border-b-mono-300 last:border-b-0"
        >
          <div
            class="text-accent-700 font-bold text-xs uppercase tracking-wider mb-10"
          >
            {{
              message.type === 'agent'
                ? $t('aiAgentTranscriptAgent', 'Agent')
                : $t('aiAgentTranscriptUser', 'User')
            }}
            <span v-if="message.harness" class="text-mono-600 font-normal">
              {{ $t('aiAgentTranscriptHarness', 'written by the server') }}
            </span>
          </div>
          <MessageContent :content="message.seen" />
        </div>
      </div>
    </PanelSection>

    <PanelSection :title="$t('aiAgentTranscriptRequests', 'Requests')">
      <template #post-title>
        <Pill :text="transcript.requests.length" />
      </template>
      <div v-if="transcript.refusedForShape" class="p-panel-gap">
        {{
          $t(
            'aiAgentTranscriptRefused',
            'Tool calls refused for the shape of their input: @count',
          ).replace('@count', String(transcript.refusedForShape))
        }}
      </div>
      <TranscriptRequest
        v-for="(request, i) in transcript.requests"
        :key="i"
        v-bind="request"
        :index="i"
      />
      <div v-if="!transcript.requests.length" class="p-panel-gap">
        {{
          $t(
            'aiAgentTranscriptNoRequests',
            'No requests since this conversation was opened.',
          )
        }}
      </div>
    </PanelSection>

    <PanelSection
      v-if="transcript.lastRequest"
      :title="$t('aiAgentTranscriptLastRequest', 'Last Request')"
      padded
    >
      <pre class="bk-agent-transcript-block">{{
        JSON.stringify(transcript.lastRequest, null, 2)
      }}</pre>
      <template #actions>
        <PanelAction
          :title="
            copiedKey === 'request'
              ? $t('aiAgentTranscriptCopied', 'Copied!')
              : $t('aiAgentTranscriptCopyJson', 'Copy JSON')
          "
          icon="bk_mdi_content_copy"
          @click="copyLastRequest"
        />
      </template>
    </PanelSection>
  </div>
</template>

<script lang="ts" setup>
import { ref, onBeforeUnmount, useBlokkli } from '#imports'
import type {
  Transcript,
  TranscriptToolDefinition,
} from '#blokkli/agent/shared/types'
import PanelSection from '#blokkli/editor/components/Panel/Section/index.vue'
import PanelDetails from '#blokkli/editor/components/Panel/Details/index.vue'
import PanelAction from '#blokkli/editor/components/Panel/Action/index.vue'
import MessageContent from './MessageContent.vue'
import TranscriptRequest from './Request/index.vue'
import { Pill } from '#blokkli/editor/components'

const props = defineProps<{ transcript: Transcript }>()

const { $t } = useBlokkli()

type CopyKey = 'request' | 'conversation'

const copiedKey = ref<CopyKey | null>(null)
let copiedTimeout: ReturnType<typeof setTimeout> | null = null

onBeforeUnmount(() => {
  if (copiedTimeout) {
    clearTimeout(copiedTimeout)
  }
})

function toolTitle(tool: TranscriptToolDefinition): string {
  if (!tool.deferred) return tool.name
  return $t(
    'aiAgentTranscriptToolDeferred',
    '@name (loaded on demand)',
  ).replace('@name', tool.name)
}

function flashCopied(key: CopyKey) {
  copiedKey.value = key
  if (copiedTimeout) {
    clearTimeout(copiedTimeout)
  }
  copiedTimeout = setTimeout(() => {
    copiedKey.value = null
    copiedTimeout = null
  }, 2000)
}

function copyLastRequest() {
  const json = JSON.stringify(props.transcript.lastRequest, null, 2)
  navigator.clipboard.writeText(json).then(() => flashCopied('request'))
}

function copyConversation() {
  // The mock provider plays this as a script. It skips the entries marked
  // `harness`, which the server writes again.
  const snapshot = props.transcript.messages.map((m) => ({
    type: m.type,
    content: m.seen,
    ...(m.harness ? { harness: true } : {}),
  }))
  const json = JSON.stringify(snapshot, null, 2)
  navigator.clipboard.writeText(json).then(() => flashCopied('conversation'))
}
</script>

<script lang="ts">
export default {
  name: 'AgentTranscript',
}
</script>

<style lang="postcss">
.bk-agent-transcript-block {
  @apply bg-mono-100 rounded p-10 m-0 whitespace-pre-wrap break-words text-xs font-mono text-mono-900;
}
</style>
