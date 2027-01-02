<template>
  <li
    class="bk-panel-item relative border-l-4"
    :class="
      current
        ? 'border-l-accent-700 bg-accent-50'
        : 'border-l-transparent hover:bg-mono-50'
    "
    data-test="diff-approval-row"
    :data-approval-row="unitKey"
    :data-test-key="unitKey"
    :data-test-active="current"
    :data-test-selected="accepted"
    :data-test-kind="kind"
    :data-test-shown="isShown"
    :data-test-can-show="canBeShown"
  >
    <!-- The whole row shows its change on the page. -->
    <button
      type="button"
      class="absolute top-0 left-0 size-full"
      :aria-label="
        $t('aiAgentApprovalShowChange', 'Show the change: @label').replace(
          '@label',
          label,
        )
      "
      @click.prevent="$emit('activate')"
    />

    <div class="relative pointer-events-none flex gap-10 py-10 pl-[6px] pr-10">
      <button
        type="button"
        class="pointer-events-auto shrink-0 size-24 rounded flex items-center justify-center text-white"
        :class="
          accepted
            ? 'bg-lime-normal hover:bg-lime-dark'
            : 'bg-red-normal hover:bg-red-dark'
        "
        :aria-pressed="accepted"
        :title="
          accepted
            ? $t('aiAgentApprovalAccepted', 'Accepted')
            : $t('aiAgentApprovalRejected', 'Rejected')
        "
        data-test="diff-approval-toggle"
        @click.prevent="$emit('toggle')"
      >
        <Icon
          :name="accepted ? 'bk_mdi_check' : 'bk_mdi_close'"
          class="size-20"
        />
      </button>

      <div class="flex-1 min-w-0 flex flex-col gap-5">
        <div class="h-24 flex items-center gap-8 text-sm">
          <span class="font-semibold truncate">{{ label }}</span>
          <span v-if="part" class="text-mono-600 whitespace-nowrap">{{
            part
          }}</span>
          <button
            v-if="current && canEdit"
            type="button"
            class="pointer-events-auto ml-auto shrink-0 h-24 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-mono-700 hover:text-accent-700"
            data-test="diff-approval-edit"
            @click.prevent="$emit('edit')"
          >
            <Icon name="bk_mdi_edit" class="size-15" />
            <span class="leading-none translate-y-1">{{
              $t('aiAgentApprovalEdit', 'Edit')
            }}</span>
          </button>
        </div>

        <div
          v-if="noteNotShown"
          class="flex items-center gap-5 text-xs text-mono-600"
        >
          <Icon name="bk_mdi_visibility_off" class="shrink-0 size-15" />
          <span>{{
            $t('aiAgentApprovalNotShown', 'Not shown on the page')
          }}</span>
        </div>

        <!-- eslint-disable vue/no-v-html -- the change, sanitised -->
        <div
          class="bk-approval-diff bk-inline-diff"
          :class="{ 'opacity-50': !accepted }"
          v-html="html"
        />
        <!-- eslint-enable vue/no-v-html -->

        <p v-if="formattingOnly" class="text-xs text-mono-600">
          {{
            $t(
              'aiAgentApprovalFormattingOnly',
              'Only the formatting changes, not the text.',
            )
          }}
        </p>

        <div v-if="!accepted && withReason" class="pointer-events-auto mt-3">
          <ApprovalReason
            :model-value="reason"
            :placeholder="
              $t(
                'aiAgentBatchRewriteReasonPlaceholder',
                'Reason for rejection (optional)',
              )
            "
            data-test="diff-approval-reason"
            @update:model-value="$emit('update:reason', $event)"
            @navigate="$emit('navigate', $event)"
          />
        </div>
      </div>
    </div>
  </li>
</template>

<script setup lang="ts">
import { useBlokkli } from '#imports'
import { Icon } from '#blokkli/editor/components'
import ApprovalReason from '../../Reason/index.vue'
import type { PanelRow } from '../../types'

/**
 * A change in the approval's list: whether it's accepted, the field and its
 * part, the change in full, and the reason when it's rejected.
 */
defineProps<
  PanelRow & {
    /** The change that the page shows. */
    current: boolean
    /**
     * A rejection has the field for its reason here. Not when the block's
     * changes are rejected all together: they have one below them.
     */
    withReason: boolean
    /**
     * Say that the page can't show the change. The block says it for all of
     * its changes if it can show none.
     */
    noteNotShown: boolean
  }
>()

defineEmits<{
  activate: []
  toggle: []
  edit: []
  'update:reason': [value: string]
  /** Tab in the reason's field: on to the next change, or the one before. */
  navigate: [direction: 'prev' | 'next']
}>()

const { $t } = useBlokkli()
</script>

<style lang="postcss">
/* A change's text, which can have the blocks of a formatted text. The marks'
   own styles are `.bk-inline-diff`'s. */
.bk-approval-diff {
  @apply text-sm leading-relaxed;
  word-break: break-word;

  p,
  ul,
  ol,
  blockquote,
  h1,
  h2,
  h3,
  h4,
  h5,
  h6,
  pre {
    @apply m-0;
  }

  > * + * {
    @apply mt-8;
  }

  h1,
  h2,
  h3,
  h4,
  h5,
  h6 {
    @apply font-bold;
  }

  ul,
  ol {
    list-style-position: outside;
    padding-inline-start: 18px;
  }

  ul {
    list-style-type: disc;
  }

  ol {
    list-style-type: decimal;
  }

  blockquote {
    @apply pl-10 border-l-2 border-l-mono-400;
  }

  pre {
    @apply font-mono whitespace-pre-wrap;
  }

  table {
    @apply w-full border-collapse;
  }

  td,
  th {
    @apply p-3 border border-mono-300 text-left align-top;
  }

  img {
    @apply max-w-full h-auto;
  }
}
</style>
