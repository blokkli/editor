<template>
  <section
    class="rounded border border-mono-300 bg-white"
    data-test="model-test-routing"
  >
    <header class="p-10">
      <h3 class="text-sm font-semibold text-mono-900">The routing</h3>
      <p class="text-xs text-mono-600">
        What the small model would load for each case's first prompt, if the
        prompt began a conversation on this page, and for
        {{ ROUTING_PROBES.length }} prompts on a selection that no case starts
        with: {{ MESSAGES.length }} prompts, each asked {{ TIMES }} times. No
        conversation is started.
      </p>
    </header>
    <div class="flex flex-col gap-8 p-10 border-t border-mono-200">
      <div class="flex items-center gap-10">
        <button
          type="button"
          class="bk-button bk-is-small"
          :class="isRouting ? 'bk-is-loading' : ''"
          :disabled="isRouting"
          data-test="model-test-route"
          @click.prevent="routeCases"
        >
          Route the cases
        </button>
        <span v-if="isRouting" class="text-xs text-mono-700">
          {{ done }} of {{ TOTAL }}
        </span>
      </div>
      <p
        v-if="stored"
        class="text-xs text-mono-700"
        data-test="model-test-routed"
      >
        Stored as <code class="break-all">{{ stored }}</code>
      </p>
      <p v-if="stored && unanswered" class="text-xs text-mono-700">
        {{ unanswered }} of {{ TOTAL }} answers aren't the model's: the request
        failed, the server has no key, or a mock script answered.
      </p>
      <p
        v-if="error"
        class="text-xs text-red-dark"
        data-test="model-test-route-error"
      >
        {{ error }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref, useBlokkli, useRoute } from '#imports'
import { CONVERSATIONS, ROUTING_PROBES } from '../cases'
import { routePrompt } from '../agentPanel'
import type {
  ModelTestRoutedMessage,
  ModelTestRoutedPrompt,
  ModelTestRoutingRecord,
  ModelTestStored,
} from '../types'

const props = defineProps<{
  /** The run's name: the folder the result is stored in. */
  run: string
}>()

/** How often each prompt is asked: the routing doesn't always pick the same. */
const TIMES = 3
/** How many requests run at once. */
const AT_ONCE = 4

/**
 * Every case's first prompt, of the full run: an editor mostly starts a
 * conversation for a task, so each is asked as a conversation's first message,
 * also where it follows another case in the run. With what the case has
 * selected then, which the routing is told. And the probes: prompts on a
 * selection that no case starts with.
 */
const MESSAGES: ModelTestRoutedPrompt[] = [
  ...CONVERSATIONS.flatMap((conversation) =>
    conversation.cases.flatMap((testCase, index) => {
      const prompt = testCase.steps.find((step) => step.type === 'prompt')
      return prompt
        ? [
            {
              case: testCase.id,
              conversation: conversation.id,
              opens: index === 0,
              text: prompt.text,
              selection: testCase.selection ?? [],
            },
          ]
        : []
    }),
  ),
  ...ROUTING_PROBES.map((probe) => ({
    case: null,
    probe: probe.id,
    text: probe.text,
    selection: probe.selection,
  })),
]
const TOTAL = MESSAGES.length * TIMES

const { eventBus, state } = useBlokkli()
const route = useRoute()

const isRouting = ref(false)
const done = ref(0)
const stored = ref('')
const unanswered = ref(0)
const error = ref('')

async function routeCases() {
  stored.value = ''
  error.value = ''
  unanswered.value = 0
  // Two runs in one folder can't be told apart afterwards.
  if (!props.run) {
    error.value = 'Name the run first.'
    return
  }
  isRouting.value = true
  done.value = 0
  try {
    // The routing is asked through the agent, which loads with its panel.
    eventBus.emit('sidebar:open', 'agent')

    const startedAt = Date.now()
    const messages: ModelTestRoutedMessage[] = MESSAGES.map((message) => ({
      ...message,
      picks: [],
    }))
    const queue = messages.flatMap((message) =>
      Array.from({ length: TIMES }, () => message),
    )
    let isMissing = false
    const work = async () => {
      for (
        let message = queue.shift();
        message && !isMissing;
        message = queue.shift()
      ) {
        const asked = performance.now()
        const picked = await routePrompt(message.text, message.selection)
        if (!picked) {
          isMissing = true
          return
        }
        message.picks.push({ ...picked, ms: performance.now() - asked })
        done.value++
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, work))
    if (isMissing) {
      error.value =
        "The agent doesn't answer. Open its panel, and wait until it's ready."
      return
    }

    const record: ModelTestRoutingRecord = {
      run: props.run,
      startedAt,
      path: route.path,
      editMode: state.editMode.value,
      times: TIMES,
      messages,
    }
    const answer = await $fetch<ModelTestStored>('/api/model-test/routing', {
      method: 'POST',
      body: record,
    })
    stored.value = answer.file
    unanswered.value = messages
      .flatMap((message) => message.picks)
      .filter((picked) => !picked.usage).length
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  } finally {
    isRouting.value = false
  }
}

defineOptions({
  name: 'ModelTestRouting',
})
</script>
