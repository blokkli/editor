<template>
  <section
    class="rounded border border-mono-300 bg-white"
    data-test="model-test-conversation"
    :data-test-id="id"
  >
    <header class="flex items-start gap-8 p-10">
      <div class="flex-1 min-w-0">
        <h3 class="text-sm font-semibold text-mono-900">
          {{ number }}. {{ title }}
        </h3>
        <p class="text-xs text-mono-600">{{ target.title }} · {{ caseIds }}</p>
      </div>
      <a
        v-if="!isHere && !user"
        :href="link"
        class="bk-button bk-is-small bk-is-outline shrink-0"
        data-test="model-test-open"
      >
        Open
      </a>
    </header>

    <div
      v-if="user"
      class="flex flex-col gap-5 p-10 border-t border-mono-200 text-xs text-mono-700"
    >
      <p>
        As {{ user.name }}: the command logs in and opens the page. Afterwards,
        log in as Anna Keller again.
      </p>
      <code class="break-all">{{ user.login }}</code>
      <button
        type="button"
        class="bk-button bk-is-small bk-is-outline self-start"
        @click.prevent="ui.copyTextToClipboard(user.login)"
      >
        Copy the command
      </button>
    </div>

    <template v-if="isHere">
      <div class="flex flex-col gap-8 p-10 border-t border-mono-200">
        <p v-if="before" class="text-xs text-mono-700">{{ before }}</p>
        <button
          type="button"
          class="bk-button bk-is-small self-start"
          data-test="model-test-start"
          @click.prevent="$emit('start')"
        >
          {{
            discard ? 'Discard changes, new conversation' : 'New conversation'
          }}
        </button>
      </div>
      <TestCase
        v-for="testCase in cases"
        :key="testCase.id"
        v-bind="testCase"
        :used="usedSteps(testCase.id)"
        @use="(step, text) => $emit('use', testCase.id, step, text)"
      />
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, useBlokkli, useRoute } from '#imports'
import { PAGES, editorLink } from '../cases'
import TestCase from '../Case/index.vue'
import type { ModelTestConversation } from '../types'

const props = defineProps<
  ModelTestConversation & {
    /** Its place in the run. */
    number: number
    /** The prompts that went into the agent's input, as `<case>:<step>`. */
    used: string[]
  }
>()

defineEmits<{
  start: []
  use: [caseId: number, step: number, text: string]
}>()

const { ui } = useBlokkli()
const route = useRoute()

const target = computed(() => PAGES[props.page])
const link = computed(() => editorLink(target.value))
const isHere = computed(() => route.path === target.value.path)

const caseIds = computed(() => {
  const ids = props.cases.map((testCase) => testCase.id).join(', ')
  return props.cases.length === 1 ? `case ${ids}` : `cases ${ids}`
})

function usedSteps(caseId: number): number[] {
  return props.used
    .filter((key) => key.startsWith(`${caseId}:`))
    .map((key) => Number(key.split(':')[1]))
}

defineOptions({
  name: 'ModelTestConversation',
})
</script>
