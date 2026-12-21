<template>
  <div
    class="my-15 flex items-start gap-8 rounded-xl border p-10 text-sm"
    :class="
      isMarker
        ? 'border-dashed border-mono-400 text-mono-700'
        : 'border-yellow-normal bg-yellow-light text-yellow-dark'
    "
    role="note"
    data-test="agent-notice"
    :data-test-notice="notice"
  >
    <Icon :name="icon" class="size-18 shrink-0" />
    <span class="min-w-0 text-pretty">{{ text }}</span>
  </div>
</template>

<script lang="ts" setup>
import { computed, useBlokkli } from '#imports'
import type { BlokkliIcon } from '#blokkli-build/icons'
import type { ConversationNotice } from '#blokkli/agent/app/types'
import { Icon } from '#blokkli/editor/components'

/**
 * A line of the panel's own: neither the user's nor the assistant's. One
 * that only marks a place in the conversation is quiet, one that says why
 * the user's task was interrupted stands out.
 */
const props = defineProps<{
  id: string
  timestamp: number
  type: 'notice'
  notice: ConversationNotice
}>()

const { $t } = useBlokkli()

const isMarker = computed(() => props.notice === 'conversation_summarised')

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
  }
  return 'bk_mdi_stop_circle'
})
</script>
