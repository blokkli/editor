<template>
  <!-- As in the panel: in the input's row, or below the words of a message,
  at a sidebar's width. -->
  <div
    class="mx-auto w-[380px] max-w-full"
    :class="
      inverted
        ? 'grid gap-8 rounded-lg bg-accent-700 p-10'
        : 'flex flex-wrap gap-5 rounded border border-mono-300 bg-white p-10'
    "
  >
    <Attachment
      v-for="attachment in attachments"
      :key="attachment.id"
      :attachment
      :inverted
      :removable="!inverted"
    />
  </div>
</template>

<script lang="ts" setup>
import { attachedImages } from '#blokkli/agent/app/helpers/attachments'
import type { Attachment as AttachmentType } from '#blokkli/agent/app/types'
import Attachment from './index.vue'
import { provideStoryImages } from './Images.story'

const props = defineProps<{
  attachments: AttachmentType[]
  /** In a message of the user, in place of the input. */
  inverted?: boolean
  /** The browser no longer has the images. */
  isGone?: boolean
}>()

provideStoryImages(attachedImages(props.attachments), props.isGone)
</script>
