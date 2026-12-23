<template>
  <button
    v-if="url"
    :title="$t('aiAgentViewAttachment', 'View attachment')"
    class="flex items-center justify-center w-fit max-w-full min-w-40 min-h-40 rounded border overflow-hidden bg-white hover:border-accent-400"
    :class="inverted ? 'border-accent-500' : 'border-accent-300'"
    data-test="agent-image"
    @click="isEnlarged = true"
  >
    <img
      :src="url"
      :alt="title"
      :width="attachment.width"
      :height="attachment.height"
      class="block size-auto max-w-full"
      :class="inverted ? 'max-h-200' : 'max-h-80'"
    />
  </button>
  <div
    v-else
    class="flex items-center gap-5 p-10 text-xs rounded border border-dashed"
    :class="
      inverted
        ? 'border-accent-500 text-white/70'
        : 'border-mono-400 text-mono-600'
    "
    data-test="agent-image-missing"
  >
    <Icon name="bk_mdi_broken_image" class="size-18 shrink-0" />
    {{ $t('aiAgentImageMissing', 'Image no longer available') }}
  </div>
  <Teleport :to="ui.mainLayoutElement.value">
    <BlokkliTransition name="slide-up">
      <DialogModal
        v-if="url && isEnlarged"
        :id="'attachment-modal-' + attachment.id"
        :title
        :width="1200"
        hide-buttons
        flush
        @cancel="isEnlarged = false"
      >
        <img
          :src="url"
          :alt="title"
          :width="attachment.width"
          :height="attachment.height"
          class="block h-auto max-w-full mx-auto"
        />
      </DialogModal>
    </BlokkliTransition>
  </Teleport>
</template>

<script lang="ts" setup>
import { computed, ref, useBlokkli } from '#imports'
import {
  Icon,
  BlokkliTransition,
  DialogModal,
} from '#blokkli/editor/components'
import type { ImageAttachment } from '#blokkli/agent/app/types'

const props = defineProps<{
  attachment: ImageAttachment
  /** Where the image is. Null when the browser no longer has it. */
  url: string | null
  inverted?: boolean
}>()

const { $t, ui } = useBlokkli()

const isEnlarged = ref(false)

const title = computed(
  () => props.attachment.name || $t('aiAgentImage', 'Image'),
)
</script>
