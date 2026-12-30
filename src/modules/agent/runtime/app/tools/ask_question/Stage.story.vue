<template>
  <!-- The panel around a question that waits for its answer: its padding, at
  a sidebar's width, below the conversation that led to it. -->
  <div
    class="mx-auto max-w-full rounded border border-mono-300 bg-white p-10"
    :class="narrow ? 'w-[280px]' : 'w-[400px]'"
  >
    <Conversation
      :history
      :active-item="null"
      :is-thinking="false"
      :tool-details
    />
    <AskQuestion :context :params />
  </div>
</template>

<script lang="ts" setup>
import Conversation from '../../components/Conversation/index.vue'
import AskQuestion from './Component.vue'
import type { ConversationItem, McpToolContext } from '#blokkli/agent/app/types'
import type { AskQuestionParams } from './index'

defineProps<{
  params: AskQuestionParams
  history: ConversationItem[]
  /** The narrowest sidebar (280px) in place of a usual one (400px). */
  narrow?: boolean
}>()

const toolDetails = new Map<string, unknown>()

// The card gets a context as every tool's component does, and reads nothing
// of it.
const context = {} as McpToolContext
</script>
