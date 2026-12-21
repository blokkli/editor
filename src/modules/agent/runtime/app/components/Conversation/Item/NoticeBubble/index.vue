<template>
  <div
    class="my-15 flex items-start gap-8 rounded-xl border border-yellow-normal bg-yellow-light p-10 text-sm text-yellow-dark"
    role="note"
  >
    <Icon :name="icon" class="size-18 shrink-0" />
    <span class="min-w-0 text-pretty">{{ text }}</span>
  </div>
</template>

<script setup lang="ts">
import type { BlokkliIcon } from '#blokkli-build/icons'
import { Icon } from '#blokkli/editor/components'

/**
 * What the panel says about something that interrupted the user's task: a
 * box in the error row's shape, in yellow.
 */
defineProps<{
  text: string
  icon: BlokkliIcon
}>()
</script>
