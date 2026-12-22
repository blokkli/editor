<template>
  <ToolCard
    class="mt-0! overflow-hidden border-0 rounded-b-none rounded-t-lg border-dashed border-b border-b-mono-300"
    icon="bk_mdi_inventory"
    :title="plan.title"
    :hide-cancel="!pendingApproval"
    data-test="agent-plan"
    @cancel="$emit('reject')"
  >
    <!-- The panel's footer can't be scrolled: a long plan scrolls in itself. -->
    <div
      class="flex flex-col gap-10 px-10 text-sm py-8 overflow-y-auto bk-scrollbar-light"
      :class="pendingApproval ? 'max-h-[60vh]' : 'max-h-[40vh]'"
    >
      <PlanStep
        v-for="(step, index) in plan.steps"
        :key="index"
        v-bind="step"
        :number="index + 1"
        :pending-approval
      />
    </div>

    <template v-if="pendingApproval" #actions>
      <button
        class="bk-button bk-scheme-lime bk-is-fullwidth"
        data-test="agent-plan-approve"
        @click="$emit('approve')"
      >
        <Icon name="bk_mdi_check" />
        {{ $t('aiAgentApprovePlan', 'Accept plan') }}
      </button>
    </template>
  </ToolCard>
</template>

<script lang="ts" setup>
import { useBlokkli } from '#imports'
import { Icon } from '#blokkli/editor/components'
import type { ClientPlanState } from '#blokkli/agent/shared/types'
import ToolCard from '../ToolCard/index.vue'
import PlanStep from './Step/index.vue'

defineProps<{
  plan: ClientPlanState
  pendingApproval: boolean
}>()

defineEmits<{
  approve: []
  reject: []
}>()

const { $t } = useBlokkli()
</script>
