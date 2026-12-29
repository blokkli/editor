<template>
  <div
    class="sticky bottom-0 flex flex-col gap-5 p-10 bg-white border-t border-mono-300"
  >
    <div class="flex items-start gap-8">
      <textarea
        v-model="remarks"
        rows="1"
        class="bk-form-input flex-1 min-w-0"
        aria-label="Remarks"
        placeholder="Remarks: an error, a wait, a diff that looked wrong"
        data-test="model-test-remarks"
      />
      <button
        type="button"
        class="bk-button bk-is-small shrink-0"
        :class="isStoring ? 'bk-is-loading' : ''"
        :disabled="isStoring"
        data-test="model-test-store"
        @click.prevent="store"
      >
        Store conversation
      </button>
    </div>
    <p
      v-if="stored"
      class="text-xs text-mono-700"
      data-test="model-test-stored"
    >
      Stored as <code class="break-all">{{ stored }}</code>
    </p>
    <p v-if="error" class="text-xs text-red-dark" data-test="model-test-error">
      {{ error }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { ref, useBlokkli, useRoute } from '#imports'
import { CONVERSATIONS } from '../cases'
import { casesOf, readStreams, readTranscript } from '../agentPanel'
import { readHistory, readPage } from '../page'
import type { ModelTestRecord, ModelTestStored } from '../types'

const props = defineProps<{
  /** The run's name: the folder its conversations are stored in. */
  run: string
}>()

/**
 * What the tester saw that a transcript doesn't have: an error, a wait, a
 * diff that looked wrong, how the reply read. Stored with the conversation.
 */
const remarks = defineModel<string>('remarks', { required: true })

const app = useBlokkli()
const route = useRoute()

const isStoring = ref(false)
const stored = ref('')
const error = ref('')

async function store() {
  stored.value = ''
  error.value = ''
  // Two runs in one folder can't be told apart afterwards.
  if (!props.run) {
    error.value = 'Name the run first.'
    return
  }
  isStoring.value = true
  try {
    const transcript = await readTranscript()
    if (!transcript) {
      error.value =
        "The agent doesn't answer. Open its panel, and wait for its reply to end."
      return
    }
    if (!transcript.messages.length) {
      error.value = 'The conversation has no message yet.'
      return
    }
    const record: ModelTestRecord = {
      run: props.run,
      // A conversation that was restored has no request of this connection.
      startedAt: transcript.requests[0]?.at ?? Date.now(),
      cases: casesOf(transcript, CONVERSATIONS).map((testCase) => testCase.id),
      path: route.path,
      remarks: remarks.value,
      page: await readPage(app),
      history: readHistory(app),
      transcript,
      streams: readStreams(),
    }
    const answer = await $fetch<ModelTestStored>('/api/model-test/transcript', {
      method: 'POST',
      body: record,
    })
    stored.value = answer.file
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught)
  } finally {
    isStoring.value = false
  }
}

defineOptions({
  name: 'ModelTestSave',
})
</script>
