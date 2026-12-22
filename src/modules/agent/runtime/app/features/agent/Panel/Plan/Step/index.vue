<template>
  <div
    class="flex items-start gap-8"
    data-test="agent-plan-step"
    :data-test-status="status"
  >
    <StatusIcon :status="ICON_STATUS[status]" :bullet-text="number" />
    <div class="flex-1 min-w-0">
      <div
        :class="{
          'text-mono-500': status === 'completed',
          'font-medium': status === 'in_progress' || pendingApproval,
          'text-mono-600': status === 'pending' && !pendingApproval,
        }"
      >
        <button
          v-if="description && !pendingApproval"
          type="button"
          class="flex w-full items-start gap-5 text-left hover:text-accent-700"
          data-test="agent-plan-step-toggle"
          :aria-expanded="isOpen"
          @click="isOpen = !isOpen"
        >
          <span
            class="flex-1"
            :class="{ 'line-through': status === 'completed' }"
          >
            {{ label }}
          </span>
          <Icon
            name="bk_mdi_arrow_drop_down"
            class="shrink-0 size-20"
            :class="{ 'rotate-180': isOpen }"
          />
        </button>
        <template v-else>{{ label }}</template>
      </div>
      <TransitionHeight opacity>
        <div v-if="description && (pendingApproval || isOpen)">
          <Markdown
            class="bk-agent-message-text text-mono-600 pt-2"
            :content="description"
            data-test="agent-plan-step-description"
          />
        </div>
      </TransitionHeight>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref } from '#imports'
import { Icon, StatusIcon, TransitionHeight } from '#blokkli/editor/components'
import Markdown from '#blokkli/agent/app/components/Markdown/index.vue'
import type { ClientPlanStep } from '#blokkli/agent/shared/types'

defineProps<
  ClientPlanStep & {
    number: number
    /**
     * The plan waits for its approval: the description is in view, since the
     * user approves it. After that it opens on a click.
     */
    pendingApproval: boolean
  }
>()

const isOpen = ref(false)

const ICON_STATUS = {
  pending: 'pending',
  in_progress: 'active',
  completed: 'success',
} as const
</script>
