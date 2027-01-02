<template>
  <PluginSidebar
    id="model-test"
    title="Model test"
    icon="bk_mdi_fact_check"
    :weight="220"
    region="right"
  >
    <div class="flex flex-col min-h-full">
      <div class="flex flex-col flex-1 gap-15 p-15">
        <p class="text-sm text-mono-600">
          Conversations with the real model, to compare one run with another. A
          click on a prompt puts it into the agent's input. Store each
          conversation when its cases are done.
        </p>

        <div class="flex items-end gap-10">
          <label class="flex flex-col flex-1 min-w-0 gap-5">
            <span class="bk-form-label">Run</span>
            <input
              v-model.trim="run"
              type="text"
              class="bk-form-input w-full"
              placeholder="baseline"
              data-test="model-test-run"
            />
          </label>
          <label class="flex items-center gap-5 h-40 text-sm text-mono-800">
            <input
              v-model="isShort"
              type="checkbox"
              data-test="model-test-short"
            />
            Short run
          </label>
        </div>

        <TestConversation
          v-for="conversation in conversations"
          :key="conversation.id"
          v-bind="conversation"
          :used
          @start="start(conversation)"
          @use="use"
        />

        <button
          type="button"
          class="self-start text-xs text-mono-600 underline"
          @click.prevent="used = []"
        >
          Clear the ticks
        </button>

        <TestRouting :run />
      </div>

      <StoreConversation v-model:remarks="remarks" :run />
    </div>
  </PluginSidebar>
</template>

<script setup lang="ts">
import { computed, defineBlokkliFeature, ref, useBlokkli } from '#imports'
import { PluginSidebar } from '#blokkli/editor/plugins'
import { CONVERSATIONS } from './cases'
import { startConversation, waitForInput, writePrompt } from './agentPanel'
import TestConversation from './Conversation/index.vue'
import StoreConversation from './Save/index.vue'
import TestRouting from './Routing/index.vue'
import type { ModelTestConversation } from './types'

// The model test's cases next to the agent's panel: where each one runs, its
// prompts to send, and a button that stores the conversation's transcript as
// a file of the repository. Below them, a button that asks the routing about
// every case. On the dev server only.
defineBlokkliFeature({
  id: 'model-test',
  label: 'Model test',
  description:
    "The agent's model test: its cases, their prompts, and the conversation's transcript as a file.",
  icon: 'bk_mdi_fact_check',
  viewports: ['desktop'],
  devOnly: true,
})

const { adapter, eventBus, state, storage, ui } = useBlokkli()

const run = storage.use('modelTest:run', '')
const isShort = storage.use('modelTest:short', true)
/** The prompts that went into the agent's input, as `<case>:<step>`. */
const used = storage.use<string[]>('modelTest:used', [])
const remarks = ref('')

/** The run's conversations, each with its number in the full run. */
const conversations = computed(() =>
  CONVERSATIONS.map((conversation, index) => ({
    ...conversation,
    number: index + 1,
    cases: conversation.cases.filter(
      (testCase) => !isShort.value || testCase.short,
    ),
  })).filter((conversation) => conversation.cases.length),
)

/** Whether the agent's panel has its input, after opening it if it's closed. */
async function agentIsOpen(): Promise<boolean> {
  eventBus.emit('sidebar:open', 'agent')
  return waitForInput()
}

async function use(caseId: number, step: number, text: string) {
  const key = `${caseId}:${step}`
  if (!used.value.includes(key)) {
    used.value = [...used.value, key]
  }
  if ((await agentIsOpen()) && (await writePrompt(text))) return
  // A plan runs, or the agent isn't there: the tester pastes it.
  ui.copyTextToClipboard(text)
}

async function start(conversation: ModelTestConversation) {
  if (
    conversation.discard &&
    state.mutations.value.length &&
    adapter.revertAllChanges
  ) {
    const revert = adapter.revertAllChanges
    await state.mutateWithLoadingState(() => revert())
  }
  remarks.value = ''
  // Its cases start over.
  const ids = conversation.cases.map((testCase) => `${testCase.id}:`)
  used.value = used.value.filter((key) => !ids.some((id) => key.startsWith(id)))
  if (await agentIsOpen()) {
    startConversation()
  }
}
</script>

<script lang="ts">
export default {
  name: 'ModelTest',
}
</script>
