<template>
  <ToolCard
    class="mt-0! overflow-hidden border-0 rounded-b-none rounded-t-lg"
    :class="{
      'border-dashed border-b border-b-mono-300': !(
        pendingApproval && canAnswer
      ),
    }"
    icon="bk_mdi_inventory"
    :title="plan.title"
    hide-cancel
    data-test="agent-plan"
  >
    <!-- The panel's footer can't be scrolled: a long plan scrolls in itself,
    so that what is below it stays in view. -->
    <div
      class="flex flex-col gap-10 px-10 text-sm py-8 overflow-y-auto bk-scrollbar-light max-h-[40vh]"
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
      <div class="flex-1 min-w-0 flex flex-col gap-10">
        <button
          class="bk-button bk-scheme-lime bk-is-fullwidth"
          data-test="agent-plan-approve"
          :disabled="!canAnswer"
          @click="$emit('approve')"
        >
          <Icon name="bk_mdi_check" />
          {{ $t('aiAgentApprovePlan', 'Accept plan') }}
        </button>
        <!-- The reason belongs to "Reject": a rule sets both apart from
        "Accept plan", which ignores what is written. -->
        <div
          class="-mx-10 px-10 pt-10 border-t border-t-mono-200 flex flex-col gap-8"
        >
          <!-- Enter is a new line here, not a submit: this isn't the
          conversation's input. -->
          <FlexTextarea
            v-model="reason"
            :min-height="50"
            :max-height="150"
            textarea-class
            rows="2"
            class="bk-is-small"
            data-test="agent-plan-reason"
            :maxlength="MAX_PLAN_REASON"
            :disabled="!canAnswer"
            :placeholder="
              $t(
                'aiAgentPlanReasonPlaceholder',
                'What should change? (optional)',
              )
            "
          />
          <button
            class="bk-button bk-scheme-red bk-is-small bk-is-fullwidth"
            data-test="agent-plan-reject"
            :disabled="!canAnswer"
            @click="onReject"
          >
            <Icon name="bk_mdi_close" />
            {{ $t('aiAgentReject', 'Reject') }}
          </button>
        </div>
      </div>
    </template>
  </ToolCard>
</template>

<script lang="ts" setup>
import { ref, useBlokkli } from '#imports'
import { FlexTextarea, Icon } from '#blokkli/editor/components'
import {
  MAX_PLAN_REASON,
  type ClientPlanState,
} from '#blokkli/agent/shared/types'
import ToolCard from '../ToolCard/index.vue'
import PlanStep from './Step/index.vue'

defineProps<{
  plan: ClientPlanState
  /**
   * The plan waits for the user's answer: its steps' descriptions are in
   * view, with the two ways to answer.
   */
  pendingApproval: boolean
  /**
   * The answer can be given now: the agent waits for it and is connected.
   * The panel's row of buttons is hidden then, so the card is the last
   * thing in its box.
   */
  canAnswer: boolean
}>()

const emit = defineEmits<{
  approve: []
  /** With what should change, or an empty text. */
  reject: [reason: string]
}>()

const { $t } = useBlokkli()

/** Why the user rejects the plan, if they say. */
const reason = ref('')

function onReject() {
  emit('reject', reason.value)
  // The agent's next plan can come before this card has left: it would
  // show this plan's reason.
  reason.value = ''
}
</script>
