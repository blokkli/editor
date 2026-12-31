<template>
  <li>
    <!-- Stays in view while its changes scroll by. -->
    <div
      class="sticky top-0 z-10 flex gap-10 py-8 pl-10 pr-15 bg-mono-100 border-b border-b-mono-300 border-l-4 border-l-transparent"
    >
      <ItemIcon :bundle :icon class="shrink-0 size-24 p-2 text-mono-700" />
      <div class="flex-1 min-w-0 flex flex-col gap-2">
        <div class="h-24 flex items-center gap-8 text-sm">
          <span class="font-semibold truncate">{{ label }}</span>
          <span v-if="changes.length > 1" class="text-mono-600">
            {{ acceptedCount }} of {{ changes.length }}
          </span>
          <button
            v-if="changes.length > 1"
            type="button"
            class="ml-auto shrink-0 h-24 text-xs font-semibold uppercase tracking-wider text-mono-700"
            :class="
              acceptedCount ? 'hover:text-red-dark' : 'hover:text-lime-dark'
            "
            @click.prevent="setAll(!acceptedCount)"
          >
            <span class="leading-none translate-y-1">
              {{ acceptedCount ? 'Reject all' : 'Accept all' }}
            </span>
          </button>
        </div>
        <div
          v-if="place || notShown"
          class="flex items-center gap-5 text-xs text-mono-600"
        >
          <Icon
            v-if="notShown"
            name="bk_mdi_visibility_off"
            class="shrink-0 size-15"
          />
          <span class="truncate">{{ note }}</span>
        </div>
      </div>
    </div>

    <ul>
      <ApprovalPanelRow
        v-for="(change, index) in changes"
        :key="change.id"
        v-bind="change"
        :accepted="accepted[index] ?? true"
        :current="current === change.id"
        @update:accepted="setOne(index, $event)"
        @activate="$emit('activate', change.id)"
      />
    </ul>

    <!-- One reason for all that is rejected of the block. Enter is a new line. -->
    <div
      v-if="rejectedCount"
      class="flex gap-10 py-10 pl-10 pr-15 border-b border-b-mono-300 border-l-4 border-l-transparent"
    >
      <Icon
        name="bk_mdi_comment"
        class="shrink-0 size-24 p-2 text-red-normal"
      />
      <!-- The component's class goes to its textarea: the width is the
           wrapper's. -->
      <div class="flex-1 min-w-0">
        <FlexTextarea
          ref="reasonField"
          v-model="reason"
          :min-height="50"
          :max-height="150"
          textarea-class
          rows="2"
          class="bk-is-small"
          :placeholder
        />
      </div>
    </div>
  </li>
</template>

<script setup lang="ts">
import { computed, nextTick, useTemplateRef } from '#imports'
import { FlexTextarea, Icon, ItemIcon } from '#blokkli/editor/components'
import ApprovalPanelRow from './Row/index.vue'
import type { MockGroup } from '../mock'

const props = defineProps<
  MockGroup & {
    /** The id of the change that the page shows. */
    current: string
  }
>()

defineEmits<{
  activate: [id: string]
}>()

/** Per change, in the order of `changes`. */
const accepted = defineModel<boolean[]>('accepted', { required: true })
const reason = defineModel<string>('reason', { required: true })

const reasonField =
  useTemplateRef<InstanceType<typeof FlexTextarea>>('reasonField')

const acceptedCount = computed<number>(
  () => accepted.value.filter(Boolean).length,
)

const rejectedCount = computed<number>(
  () => accepted.value.length - acceptedCount.value,
)

const note = computed<string>(() =>
  [props.place, props.notShown ? 'Not shown on the page' : '']
    .filter(Boolean)
    .join(' · '),
)

const placeholder = computed<string>(() =>
  rejectedCount.value === 1
    ? 'Reason for rejection (optional)'
    : `Reason for rejecting these ${rejectedCount.value} changes (optional)`,
)

function setOne(index: number, value: boolean) {
  accepted.value = accepted.value.map((was, i) => (i === index ? value : was))
  if (!value) {
    focusReason()
  }
}

function setAll(value: boolean) {
  accepted.value = accepted.value.map(() => value)
  if (!value) {
    focusReason()
  }
}

/** A rejection without a reason yet: the next thing to do is to give one. */
async function focusReason() {
  if (reason.value) {
    return
  }
  await nextTick()
  reasonField.value?.focus()
}
</script>
