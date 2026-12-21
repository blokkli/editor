<template>
  <BubbleTool :text :icon :data-test-server-tool="tool" />
</template>

<script lang="ts" setup>
import { computed, useBlokkli } from '#imports'
import type { BlokkliIcon } from '#blokkli-build/icons'
import type { ServerToolName } from '#blokkli/agent/app/types'
import BubbleTool from '../Bubble/Tool/index.vue'

const props = defineProps<{
  id: string
  timestamp: number
  type: 'server_tool'
  tool: ServerToolName
  label: string
}>()

const { $t } = useBlokkli()

const text = computed(() => {
  if (props.tool === 'load_skills') {
    return $t('aiAgentLoadSkill', 'Using skill "@label"').replace(
      '@label',
      props.label,
    )
  }
  if (props.tool === 'load_tools') {
    return $t('aiAgentLoadTools', '@count tools loaded').replace(
      '@count',
      props.label,
    )
  }
  if (props.tool === 'create_plan') {
    return $t('aiAgentCreatePlan', 'Plan: @label').replace(
      '@label',
      props.label,
    )
  }
  if (props.tool === 'complete_plan_step') {
    return $t('aiAgentCompletePlanStep', 'Completed: @label').replace(
      '@label',
      props.label,
    )
  }
  if (props.tool === 'plan_completed') {
    return $t('aiAgentPlanCompleted', 'Plan completed: @label').replace(
      '@label',
      props.label,
    )
  }
  if (props.tool === 'conversation_summarised') {
    return $t(
      'aiAgentConversationSummarised',
      'The conversation got long, so the assistant continues from a summary of it. Messages above this line can no longer be retried or edited.',
    )
  }
  if (props.tool === 'connection_lost') {
    return $t(
      'aiAgentConnectionLost',
      'The connection was lost. The conversation continues from where it was last saved.',
    )
  }
  return props.label
})

const icon = computed<BlokkliIcon>(() => {
  if (props.tool === 'load_skills') {
    return 'bk_mdi_book_2'
  } else if (props.tool === 'create_plan') {
    return 'bk_mdi_inventory'
  } else if (props.tool === 'complete_plan_step') {
    return 'bk_mdi_check'
  } else if (props.tool === 'plan_completed') {
    return 'bk_mdi_done_all'
  } else if (props.tool === 'conversation_summarised') {
    return 'bk_mdi_summarize'
  } else if (props.tool === 'connection_lost') {
    return 'bk_mdi_cloud_off'
  }

  return 'bk_mdi_build-fill'
})
</script>
