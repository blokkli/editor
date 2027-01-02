<template>
  <div
    class="bk-agent-input flex flex-col shrink-0"
    data-test="agent-input"
    :class="{
      'bk-is-active': hasActivePlan,
    }"
  >
    <TransitionHeight opacity :duration="600">
      <div
        v-if="attachments.length"
        class="flex flex-wrap gap-5 p-10 border-b border-b-mono-300 border-dashed"
      >
        <AttachmentChip
          v-for="att in attachments"
          :key="att.id"
          :attachment="att"
          removable
          @remove="removeAttachment(att.id)"
        />
      </div>
    </TransitionHeight>
    <slot />
    <TransitionHeight opacity :duration="600">
      <div v-if="!hasActivePlan || !isProcessing">
        <FlexTextarea
          ref="textarea"
          v-model="model"
          :max-height="150"
          submit-on-enter
          paste-markdown
          :on-before-paste="onPaste"
          rows="2"
          :placeholder="placeholder"
          class="min-h-60 w-full resize-none text-base p-10 pb-0 border-none bg-transparent appearance-none text-mono-800 rounded-t-lg focus:outline-none focus:shadow-none placeholder:text-mono-400"
          data-test="agent-input-text"
          @submit="onSubmit"
        />
      </div>
    </TransitionHeight>

    <!-- Not while a plan waits for its answer: its card has the two ways to
    go on, and a new conversation or a stop would be a third and a fourth. -->
    <Actions
      v-if="!planAwaitsAnswer"
      :is-processing="isProcessing"
      :is-ready
      :can-submit="canSubmit"
      :usage-turns="usageTurns"
      :has-text
      :has-conversation
      @submit="onSubmit"
      @cancel="$emit('cancel')"
      @new-conversation="$emit('new-conversation')"
      @show-transcript="$emit('show-transcript')"
      @show-conversations="$emit('show-conversations')"
    />
  </div>
</template>

<script lang="ts" setup>
import { computed, useBlokkli, useTemplateRef } from '#imports'
import { FlexTextarea, TransitionHeight } from '#blokkli/editor/components'
import AttachmentChip from '#blokkli/agent/app/components/Attachment/index.vue'
import Actions from './Actions/index.vue'
import { generateUUID } from '#blokkli/editor/helpers/uuid'
import type { ClipboardData } from '#blokkli/editor/helpers/clipboardData'
import type { Attachment } from '#blokkli/agent/app/types'
import type { UsageTurn } from '#blokkli/agent/shared/types'

const ATTACHMENT_THRESHOLD = 500

const props = defineProps<{
  isProcessing: boolean
  /** The agent takes messages (`AgentOrchestrator.isReady`). */
  isReady: boolean
  /** Images are being attached: the message waits for them. */
  isAttaching: boolean
  takesImages: boolean
  hasPendingApproval: boolean
  hasConversation: boolean
  hasActivePlan: boolean
  /** The agent waits for the user's answer to a plan. */
  planAwaitsAnswer: boolean
  usageTurns: UsageTurn[]
}>()

const { $t } = useBlokkli()

const placeholder = computed(() => {
  if (props.isProcessing) {
    return $t('aiAgentProcessing', 'Processing', { more: true })
  }
  if (props.hasPendingApproval) {
    return $t('aiAgentAwaitingApproval', 'Awaiting your approval', {
      more: true,
    })
  }
  if (props.hasConversation) {
    return $t('reply', 'Reply', { more: true })
  }
  return $t('aiAgentPlaceholder', 'What should we work on?')
})

const emit = defineEmits<{
  (e: 'submit', attachments: Attachment[]): void
  (e: 'attach-images', files: File[]): void
  (
    e: 'cancel' | 'new-conversation' | 'show-transcript' | 'show-conversations',
  ): void
}>()

const model = defineModel<string>({ required: true })
const attachments = defineModel<Attachment[]>('attachments', { required: true })

function onPaste(data: ClipboardData): boolean {
  const images = props.takesImages ? data.images() : []
  if (images.length) {
    emit('attach-images', images)
    return true
  }
  const content = data.toMarkdown()
  if (!content || content.length < ATTACHMENT_THRESHOLD) {
    return false
  }
  if (
    attachments.value.some((a) => a.type === 'text' && a.content === content)
  ) {
    return true
  }
  attachments.value.push({
    type: 'text',
    id: generateUUID(),
    content,
    format: 'markdown',
  })
  return true
}

function removeAttachment(id: string) {
  attachments.value = attachments.value.filter((a) => a.id !== id)
}

const hasText = computed<boolean>(() => !!model.value.trim())

const canSubmit = computed<boolean>(() => {
  return (
    (hasText.value || attachments.value.length > 0) &&
    !props.isProcessing &&
    !props.isAttaching &&
    props.isReady
  )
})

function onSubmit() {
  if (!canSubmit.value) return
  emit('submit', attachments.value)
}

const textarea = useTemplateRef('textarea')

function focus() {
  textarea.value?.focus()
}

defineExpose({ focus })
</script>
