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
import { onBeforeUnmount, provide, reactive } from '#imports'
import { INJECT_AGENT_APP } from '#blokkli/agent/app/helpers/injections'
import type {
  AgentApp,
  Attachment as AttachmentType,
} from '#blokkli/agent/app/types'
import Attachment from './index.vue'

const props = defineProps<{
  attachments: AttachmentType[]
  /** In a message of the user, in place of the input. */
  inverted?: boolean
  /** The browser no longer has the images. */
  isGone?: boolean
}>()

const urls: Map<string, string> = reactive(new Map())

/** A drawing of the image's size, with its size written on it. */
function draw(id: string, width: number, height: number): void {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return
  const sky = context.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#7cb8d8')
  sky.addColorStop(1, '#f3e3c3')
  context.fillStyle = sky
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#2f6f5e'
  context.beginPath()
  context.ellipse(width / 2, height, width * 0.7, height * 0.4, 0, 0, 7)
  context.fill()
  context.fillStyle = 'white'
  context.font = `${Math.min(width, height) / 6}px sans-serif`
  context.textAlign = 'center'
  context.fillText(`${width} × ${height}`, width / 2, height * 0.85)
  canvas.toBlob((blob) => {
    if (blob) urls.set(id, URL.createObjectURL(blob))
  })
}

if (!props.isGone) {
  for (const attachment of props.attachments) {
    if (attachment.type === 'image') {
      draw(attachment.id, attachment.width, attachment.height)
    }
  }
}

// All that an attachment asks the agent for.
provide(INJECT_AGENT_APP, {
  images: { url: (id: string) => urls.get(id) ?? null },
} as unknown as AgentApp)

onBeforeUnmount(() => {
  for (const url of urls.values()) URL.revokeObjectURL(url)
})
</script>
