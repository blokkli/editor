<template>
  <!-- A marker: a rule across the conversation, its text below. -->
  <div
    v-if="isMarker"
    class="my-15 text-sm text-mono-600"
    role="note"
    data-test="agent-notice"
    :data-test-notice="notice"
  >
    <div class="flex items-center gap-10">
      <span class="h-1 flex-1 bg-mono-300" />
      <Icon :name="icon" class="size-18 shrink-0" />
      <span class="h-1 flex-1 bg-mono-300" />
    </div>
    <p class="mt-5 px-10 text-center text-pretty">{{ text }}</p>
  </div>

  <!-- What the user did: a row of the response, as its tools'. -->
  <BubbleTool
    v-else-if="isOwnAction"
    :text
    :detail="reason"
    :icon
    role="note"
    data-test="agent-notice"
    :data-test-notice="notice"
  />

  <!-- What interrupted the user's task: a box that stands out. -->
  <NoticeBubble
    v-else
    :text
    :icon
    data-test="agent-notice"
    :data-test-notice="notice"
  />
</template>

<script lang="ts" setup>
import { computed, useBlokkli } from '#imports'
import type { BlokkliIcon } from '#blokkli-build/icons'
import type { ConversationNotice } from '#blokkli/agent/app/types'
import { Icon } from '#blokkli/editor/components'
import BubbleTool from '../Bubble/Tool/index.vue'
import NoticeBubble from '../NoticeBubble/index.vue'

/**
 * A line of the panel's own: neither the user's nor the assistant's. One
 * that marks a place in the conversation (where it was summarised) is a
 * rule across it. One that says why the user's task was interrupted is a
 * box that stands out. What the user did themselves (they stopped the
 * response, they rejected a plan) is a quiet row at the response's end.
 */
const props = defineProps<{
  id: string
  timestamp: number
  type: 'notice'
  notice: ConversationNotice
  /** The user's own words that belong to it: why they rejected a plan. */
  reason?: string
}>()

const { $t } = useBlokkli()

const isMarker = computed(() => props.notice === 'conversation_summarised')

const isOwnAction = computed(
  () => props.notice === 'stopped' || props.notice === 'plan_rejected',
)

const text = computed(() => {
  switch (props.notice) {
    case 'conversation_summarised':
      return $t(
        'aiAgentConversationSummarised',
        'The conversation got long, so the assistant continues from a summary of it. Messages above this line can no longer be retried or edited.',
      )
    case 'connection_lost':
      return $t(
        'aiAgentConnectionLost',
        'The connection was lost. The conversation continues from where it was last saved.',
      )
    case 'stopped':
      return $t('aiAgentNoticeStopped', 'You stopped the response.')
    case 'plan_rejected':
      return $t('aiAgentNoticePlanRejected', 'You rejected the plan.')
    case 'calls_cut_off':
      return $t(
        'aiAgentNoticeCallsCutOff',
        'The assistant stopped: its response was too long twice in a row. Asking for smaller steps can help.',
      )
    case 'calls_failed':
      return $t(
        'aiAgentNoticeCallsFailed',
        'The assistant stopped: several attempts in a row failed.',
      )
    case 'reply_cut_off':
      return $t(
        'aiAgentNoticeReplyCutOff',
        'This reply was cut off: it reached the length limit.',
      )
    case 'refused':
      return $t(
        'aiAgentNoticeRefused',
        "The model's provider declined this request, so there is no reply. Rephrase your message, or go on with another one.",
      )
  }
  return ''
})

const icon = computed<BlokkliIcon>(() => {
  switch (props.notice) {
    case 'conversation_summarised':
      return 'bk_mdi_summarize'
    case 'connection_lost':
      return 'bk_mdi_cloud_off'
    case 'reply_cut_off':
      return 'bk_mdi_content_cut'
    case 'refused':
      return 'bk_mdi_block'
    case 'plan_rejected':
      return 'bk_mdi_close'
  }
  return 'bk_mdi_stop_circle'
})
</script>
