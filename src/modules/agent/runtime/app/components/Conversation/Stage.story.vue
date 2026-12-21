<template>
  <!-- The panel around a conversation: its padding, at a sidebar's width. -->
  <div
    class="mx-auto max-w-full rounded border border-mono-300 bg-white p-10"
    :class="narrow ? 'w-[280px]' : 'w-[400px]'"
  >
    <Conversation
      :history
      :active-item="activeItem ?? null"
      :is-thinking="!!isThinking"
      :thinking-label
      :tool-details
    />
  </div>
</template>

<script lang="ts" setup>
import Conversation from './index.vue'
import type { ConversationItem, ActiveItem } from '#blokkli/agent/app/types'

defineProps<{
  history: ConversationItem[]
  activeItem?: ActiveItem
  isThinking?: boolean
  thinkingLabel?: string
  /** The narrowest sidebar (280px) in place of a usual one (400px). */
  narrow?: boolean
}>()

const toolDetails = new Map<string, unknown>()
</script>
