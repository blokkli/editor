<template>
  <li
    class="relative border-b border-b-mono-300 border-l-4"
    :class="
      current
        ? 'border-l-accent-700 bg-accent-50'
        : 'border-l-transparent hover:bg-mono-50'
    "
  >
    <!-- The whole row shows its change on the page. -->
    <button
      type="button"
      class="absolute top-0 left-0 size-full"
      :aria-label="'Show the change: ' + label + ', ' + context"
      @click.prevent="$emit('activate')"
    />

    <div class="relative pointer-events-none flex gap-10 py-10 pl-10 pr-15">
      <button
        type="button"
        class="pointer-events-auto shrink-0 size-24 rounded flex items-center justify-center text-white"
        :class="
          accepted
            ? 'bg-lime-normal hover:bg-lime-dark'
            : 'bg-red-normal hover:bg-red-dark'
        "
        :aria-pressed="accepted"
        :title="accepted ? 'Accepted' : 'Rejected'"
        @click.prevent="accepted = !accepted"
      >
        <Icon
          :name="accepted ? 'bk_mdi_check' : 'bk_mdi_close'"
          class="size-20"
        />
      </button>

      <div class="flex-1 min-w-0 flex flex-col gap-5">
        <div class="h-24 flex items-center gap-8 text-sm">
          <span class="font-semibold">{{ label }}</span>
          <span class="text-mono-600 truncate">{{ context }}</span>
          <button
            v-if="current"
            type="button"
            class="pointer-events-auto ml-auto shrink-0 h-24 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-mono-700 hover:text-accent-700"
            @click.prevent
          >
            <Icon name="bk_mdi_edit" class="size-15" />
            <span class="leading-none translate-y-1">Edit</span>
          </button>
        </div>

        <div
          v-if="notShown"
          class="flex items-center gap-5 text-xs text-mono-600"
        >
          <Icon name="bk_mdi_visibility_off" class="size-15" />
          <span>Not shown on the page</span>
        </div>

        <div
          class="bk-inline-diff text-sm leading-relaxed"
          :class="{ 'opacity-50': !accepted }"
          v-html="diff"
        />

        <input
          v-if="!accepted"
          v-model="reason"
          type="text"
          class="bk-form-input bk-is-small pointer-events-auto mt-3"
          placeholder="Reason for rejection (optional)"
          @keydown.stop
          @keyup.stop
        />
      </div>
    </div>
  </li>
</template>

<script setup lang="ts">
import { computed } from '#imports'
import { Icon } from '#blokkli/editor/components'
import { computeDiff } from '#blokkli/editor/helpers/diff'
import type { MockChange } from '../mock'

const props = defineProps<
  MockChange & {
    /** The change that the page shows. */
    current: boolean
  }
>()

defineEmits<{
  activate: []
}>()

const accepted = defineModel<boolean>('accepted', { required: true })
const reason = defineModel<string>('reason', { required: true })

const diff = computed<string>(() => computeDiff(props.before, props.after))
</script>
