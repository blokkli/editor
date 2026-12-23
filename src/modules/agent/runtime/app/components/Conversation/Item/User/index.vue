<template>
  <div
    class="bk-agent-message bk-is-user group/message relative"
    data-test="agent-user-message"
  >
    <InlineActions
      v-if="!isEditing && (canRollback || content)"
      class="absolute top-[7px] right-10 opacity-0 group-hover/message:opacity-100 focus-within:opacity-100"
    >
      <InlineActionsButton
        v-if="canRollback"
        icon="bk_mdi_replay"
        :label="$t('aiAgentRetry', 'Retry')"
        data-test="agent-message-retry"
        @click="onRetry"
      />
      <InlineActionsButton
        v-if="canRollback"
        icon="bk_mdi_edit"
        :label="$t('edit', 'Edit')"
        data-test="agent-message-edit"
        @click="startEdit"
      />
      <InlineActionsButton
        v-if="content"
        icon="bk_mdi_content_copy"
        :label="$t('copy', 'Copy')"
        @click="onCopy"
      />
    </InlineActions>

    <div v-if="isEditing" class="bg-white rounded-lg overflow-hidden">
      <FlexTextarea
        v-model="editValue"
        :max-height="300"
        :min-height="60"
        submit-on-enter
        autofocus
        data-test="agent-message-edit-input"
        class="w-full resize-none text-base p-10 border-none bg-transparent appearance-none text-mono-900 placeholder:text-mono-300 focus:outline-none"
        @submit="submitEdit"
        @keydown="onEditKeydown"
      />
      <div
        class="flex justify-end gap-5 border-t border-t-mono-400 border-dashed p-10"
      >
        <button
          type="button"
          class="bk-button bk-scheme-mono bk-is-light bk-is-small"
          @click="cancelEdit"
        >
          {{ $t('cancel', 'Cancel') }}
        </button>
        <button
          type="button"
          class="bk-button bk-scheme-accent bk-is-small"
          :disabled="!editValue.trim() || editValue.trim() === content.trim()"
          data-test="agent-message-edit-save"
          @click="submitEdit"
        >
          {{ $t('save', 'Save') }}
        </button>
      </div>
    </div>
    <template v-else>
      <Markdown
        v-if="content"
        class="bk-agent-message-text"
        data-test="agent-message-text"
        :content="content"
      />
      <div
        v-if="attachments?.length"
        class="grid gap-8"
        :class="{ 'mt-10': content }"
      >
        <AttachmentChip
          v-for="att in attachments"
          :key="att.id"
          :attachment="att"
          inverted
        />
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, useBlokkli } from '#imports'
import Markdown from '#blokkli/agent/app/components/Markdown/index.vue'
import AttachmentChip from '../../../Attachment/index.vue'
import type { Attachment } from '#blokkli/agent/app/types'
import InlineActions from '#blokkli/editor/components/InlineActions/index.vue'
import InlineActionsButton from '#blokkli/editor/components/InlineActions/Button/index.vue'
import { FlexTextarea } from '#blokkli/editor/components'
import { useAgent } from '#blokkli/agent/app/composables/useAgent'
import { promptWithAttachments } from '#blokkli/agent/app/helpers/attachments'
import { isHistorySnapshotReachable } from '#blokkli/agent/app/helpers/historySignature'

const props = defineProps<{
  id: string
  timestamp: number
  type: 'user'
  content: string
  attachments?: Attachment[]
  historyIndexAtSend?: number
  historySignatureAtSend?: string
  summarised?: boolean
}>()

const { $t, state, ui } = useBlokkli()
const agent = useAgent(true)

const isEditing = ref(false)
const editValue = ref('')

const canRollback = computed(
  () =>
    agent &&
    !agent.isProcessing.value &&
    // The server has a summarised message only in its summary.
    !props.summarised &&
    isHistorySnapshotReachable(
      state.mutations.value,
      props.historyIndexAtSend,
      props.historySignatureAtSend,
    ),
)

function onRetry(): void {
  if (!agent) {
    return
  }
  agent.rollbackAndSend(props.id)
}

function onCopy(): void {
  ui.copyTextToClipboard(props.content)
}

function startEdit(): void {
  editValue.value = props.content
  isEditing.value = true
}

function cancelEdit(): void {
  isEditing.value = false
  editValue.value = ''
}

function submitEdit(): void {
  if (!agent) {
    return
  }
  const next = editValue.value.trim()
  if (!next || next === props.content.trim()) {
    cancelEdit()
    return
  }
  // What the user wrote stays when it's too long.
  if (!agent.checkLength(promptWithAttachments(next, props.attachments))) return
  isEditing.value = false
  agent.rollbackAndSend(props.id, next)
}

function onEditKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.stopPropagation()
    cancelEdit()
  }
}
</script>
