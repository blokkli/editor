<template>
  <!-- The panel around a question that waits for its answer: its padding, at
  a sidebar's width, below the conversation that led to it. Once answered, the
  card is gone and the conversation has the call's row. -->
  <div
    class="mx-auto max-w-full rounded border border-mono-300 bg-white p-10"
    :class="narrow ? 'w-[280px]' : 'w-[400px]'"
  >
    <Conversation
      :history="items"
      :active-item="null"
      :is-thinking="false"
      :tool-details
    />
    <AskQuestion v-if="!answer" :context :params @done="answer = $event" />
    <button v-else class="bk-button bk-is-small mt-15" @click="answer = null">
      <Icon name="bk_mdi_refresh" />
      {{ AGAIN }}
    </button>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref } from '#imports'
import { Icon } from '#blokkli/editor/components'
import Conversation from '../../components/Conversation/index.vue'
import AskQuestion from './Component.vue'
import type { ConversationItem, McpToolContext } from '#blokkli/agent/app/types'
import type { AskQuestionParams, AskQuestionResult } from './index'

// The styleguide's own text: it isn't part of the editor.
const AGAIN = 'Ask again'

const props = defineProps<{
  params: AskQuestionParams
  history: ConversationItem[]
  /** The narrowest sidebar (280px) in place of a usual one (400px). */
  narrow?: boolean
}>()

const toolDetails = new Map<string, unknown>()

// The card gets a context as every tool's component does, and reads nothing
// of it.
const context = {} as McpToolContext

const answer = ref<AskQuestionResult | null>(null)

const items = computed<ConversationItem[]>(() => [
  ...props.history,
  ...(answer.value
    ? [
        {
          id: 'story-question-answer',
          timestamp: 0,
          type: 'tool' as const,
          callId: 'story-question-answer',
          tool: 'ask_question',
          label: answer.value.label ?? '',
          status: 'success' as const,
        },
      ]
    : []),
])
</script>
