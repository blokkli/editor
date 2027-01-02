<template>
  <div class="relative max-w-full min-w-0" data-test="agent-attachment">
    <button
      v-if="removable"
      :title="$t('aiAgentRemoveAttachment', 'Remove attachment')"
      class="absolute -top-5 -right-5 bg-white border border-mono-300 size-20 flex items-center justify-center shrink-0 cursor-pointer rounded-full text-mono-700 hover:bg-red-normal hover:text-white hover:border-red-normal"
      data-test="agent-attachment-remove"
      @click="$emit('remove')"
    >
      <Icon name="bk_mdi_close" class="size-15" />
    </button>
    <AttachmentImage
      v-if="attachment.type === 'image'"
      :attachment
      :url="agent?.images.url(attachment.id) ?? null"
      :inverted
    />
    <AttachmentText v-else :attachment :inverted />
  </div>
</template>

<script lang="ts" setup>
import { useBlokkli } from '#imports'
import { Icon } from '#blokkli/editor/components'
import { useAgent } from '#blokkli/agent/app/composables/useAgent'
import type { Attachment } from '#blokkli/agent/app/types'
import AttachmentImage from './Image/index.vue'
import AttachmentText from './Text/index.vue'

defineProps<{
  attachment: Attachment
  removable?: boolean
  inverted?: boolean
}>()

defineEmits<{
  remove: []
}>()

const { $t } = useBlokkli()

// None where a stored conversation is only read: its images are in the
// browser of the person who had it.
const agent = useAgent(true)
</script>
