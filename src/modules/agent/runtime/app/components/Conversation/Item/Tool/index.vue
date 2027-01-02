<template>
  <BubbleTool
    :status="toolStatus"
    :text
    :expandable="!!detailsComponent"
    data-test="agent-tool"
    :data-test-tool="tool"
    :data-test-status="toolStatus"
  >
    <component
      :is="detailsComponent"
      v-if="detailsComponent"
      :details="details"
    />
    <!-- What the model saw: small, a click shows one large. -->
    <template v-if="images?.length" #below>
      <div class="flex flex-wrap gap-5">
        <Attachment
          v-for="image in images"
          :key="image.id"
          :attachment="image"
        />
      </div>
    </template>
  </BubbleTool>
</template>

<script lang="ts" setup>
import { computed, type Component } from '#imports'
import Attachment from '#blokkli/agent/app/components/Attachment/index.vue'
import type { ImageAttachment } from '#blokkli/agent/app/types'
import BubbleTool from '../Bubble/Tool/index.vue'

const props = defineProps<{
  id: string
  timestamp: number
  type: 'tool'
  callId: string
  tool: string
  label: string
  status: 'active' | 'success' | 'error'
  /** The images that the tool returned beside its result. */
  images?: ImageAttachment[]
  isActive?: boolean
  details?: unknown
  detailsComponent?: Component
}>()

const toolStatus = computed(() => {
  if (props.isActive) return 'active'
  return props.status
})

const text = computed(() => {
  return props.label || formatToolName(props.tool)
})

function formatToolName(tool: string): string {
  return tool.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}
</script>
