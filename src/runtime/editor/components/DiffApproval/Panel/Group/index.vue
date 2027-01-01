<template>
  <PanelSection
    :title="label"
    data-test="diff-approval-group"
    :data-approval-group="uuid"
    :data-test-uuid="uuid"
    :data-test-single="single"
  >
    <template #post-title>
      <span
        v-if="rows.length > 1"
        class="text-sm text-mono-600 whitespace-nowrap tabular-nums"
      >
        {{
          $t('aiAgentApprovalGroupCount', '@accepted of @total')
            .replace('@accepted', acceptedCount.toString())
            .replace('@total', rows.length.toString())
        }}
      </span>
    </template>

    <div
      v-if="note"
      class="flex items-center gap-5 px-10 py-5 text-xs text-mono-600 bg-mono-50 border-b border-b-mono-300"
    >
      <Icon
        v-if="notShown"
        name="bk_mdi_visibility_off"
        class="shrink-0 size-15"
      />
      <span class="truncate">{{ note }}</span>
    </div>

    <ul>
      <ApprovalRow
        v-for="row in rows"
        :key="row.unitKey"
        v-bind="row"
        :current="currentKey === row.unitKey"
        :with-reason="showReason && !single"
        :note-not-shown="!notShown && !row.canBeShown"
        @activate="$emit('activate', row.unitKey)"
        @toggle="$emit('toggle', row.unitKey)"
        @edit="$emit('edit', row.unitKey)"
        @update:reason="$emit('reason', row.unitKey, $event)"
        @navigate="$emit('navigate', $event)"
      />
    </ul>

    <!-- One reason when all of the block's changes are rejected together. -->
    <div
      v-if="showReason && single"
      class="flex gap-10 p-10 border-t border-t-mono-300"
      data-approval-shared
    >
      <Icon
        name="bk_mdi_comment"
        class="shrink-0 size-24 p-2 text-red-normal"
      />
      <!-- The field's class goes to its textarea: the width is the
           wrapper's. -->
      <div class="flex-1 min-w-0">
        <ApprovalReason
          :model-value="sharedReason"
          :placeholder="
            $t(
              'aiAgentApprovalSharedReasonPlaceholder',
              'Reason for rejecting all @total changes (optional)',
            ).replace('@total', rows.length.toString())
          "
          data-test="diff-approval-shared-reason"
          @update:model-value="$emit('sharedReason', $event)"
          @navigate="$emit('navigate', $event)"
        />
      </div>
    </div>

    <template v-if="rows.length > 1" #actions>
      <PanelAction
        :title="$t('aiAgentApprovalAcceptAll', 'Accept all')"
        icon="bk_mdi_check"
        :disabled="acceptedCount === rows.length"
        data-test="diff-approval-accept-all"
        @click.prevent="$emit('setAll', true)"
      />
      <PanelAction
        :title="$t('aiAgentApprovalRejectAll', 'Reject all')"
        icon="bk_mdi_close"
        :disabled="acceptedCount === 0"
        data-test="diff-approval-reject-all"
        @click.prevent="$emit('setAll', false)"
      />
    </template>
  </PanelSection>
</template>

<script setup lang="ts">
import { computed, useBlokkli } from '#imports'
import { Icon } from '#blokkli/editor/components'
import PanelAction from '#blokkli/editor/components/Panel/Action/index.vue'
import PanelSection from '#blokkli/editor/components/Panel/Section/index.vue'
import ApprovalReason from '../Reason/index.vue'
import ApprovalRow from './Row/index.vue'
import type { PanelGroup } from '../types'

/**
 * The changes of one block, or of the page itself, as a box of the approval's
 * list: what the block is and where, its changes, and the actions for all of
 * them.
 */
const props = defineProps<
  PanelGroup & {
    /** The key of the change that the page shows. */
    currentKey: string | null
    /** Whether a rejection can have a reason. */
    showReason: boolean
  }
>()

defineEmits<{
  activate: [unitKey: string]
  toggle: [unitKey: string]
  edit: [unitKey: string]
  reason: [unitKey: string, value: string]
  sharedReason: [value: string]
  setAll: [accepted: boolean]
  /** Tab in a reason's field: on to the next change, or the one before. */
  navigate: [direction: 'prev' | 'next']
}>()

const { $t } = useBlokkli()

const acceptedCount = computed<number>(
  () => props.rows.filter((row) => row.accepted).length,
)

const note = computed<string>(() =>
  [
    props.place,
    props.notShown
      ? $t('aiAgentApprovalNotShown', 'Not shown on the page')
      : '',
  ]
    .filter(Boolean)
    .join(' · '),
)
</script>
