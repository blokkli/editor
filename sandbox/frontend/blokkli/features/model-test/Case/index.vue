<template>
  <div
    class="flex flex-col gap-8 p-10 border-t border-mono-200"
    data-test="model-test-case"
    :data-test-id="id"
  >
    <h4 class="text-sm font-semibold text-mono-900">
      Case {{ id }}: {{ title }}
    </h4>
    <p v-if="about" class="text-xs text-mono-600">{{ about }}</p>

    <ol class="flex flex-col gap-5">
      <li v-for="(step, index) in steps" :key="index">
        <button
          v-if="step.type === 'prompt'"
          type="button"
          class="flex items-start gap-8 w-full p-8 text-left text-sm rounded border border-mono-300 hover:border-accent-600 hover:bg-accent-50"
          :class="used.includes(index) ? 'text-mono-500' : 'text-mono-900'"
          data-test="model-test-prompt"
          title="Put it into the agent's input"
          @click.prevent="$emit('use', index, step.text)"
        >
          <Icon
            class="size-18 shrink-0"
            :name="
              used.includes(index) ? 'bk_mdi_check' : 'bk_mdi_arrow_forward'
            "
          />
          <span>{{ step.text }}</span>
        </button>
        <p v-else class="px-8 text-xs text-mono-700">
          <em>By hand:</em> {{ step.text }}
        </p>
      </li>
    </ol>

    <details class="text-xs text-mono-700">
      <summary class="cursor-pointer">What counts</summary>
      <div class="flex flex-col gap-5 pt-5">
        <p><strong>Expected:</strong> {{ expected }}</p>
        <p><strong>A finding:</strong> {{ finding }}</p>
        <p v-if="remark"><strong>A remark:</strong> {{ remark }}</p>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { Icon } from '#blokkli/editor/components'
import type { ModelTestCase } from '../types'

defineProps<
  ModelTestCase & {
    /** The steps whose prompts went into the agent's input. */
    used: number[]
  }
>()

defineEmits<{
  use: [step: number, text: string]
}>()

defineOptions({
  name: 'ModelTestCase',
})
</script>
