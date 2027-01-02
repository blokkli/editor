<template>
  <!-- The header of the question in view is the card's title. -->
  <ToolCard
    icon="bk_mdi_help"
    :title="current.header"
    data-test="agent-ask-question"
    @cancel="cancel"
  >
    <template v-if="hasSeveral" #header>
      <!-- As wide as its widest text, so that the button beside it stays
           where it is from question to question. -->
      <span
        class="mr-5 min-w-[5ch] text-center text-xs font-normal text-mono-600 whitespace-nowrap tabular-nums"
        data-test="agent-ask-question-position"
      >
        {{ step + 1 }} / {{ params.questions.length }}
      </span>
    </template>

    <Question
      :id="'ask-question-' + step"
      :key="step"
      v-model="currentGiven"
      :question="current.question"
      :options="current.options"
      :multi-select="current.multiSelect"
    />

    <!-- Several questions always have two buttons, grey but for the last
         question's "Confirm". -->
    <template #actions>
      <button
        v-if="hasSeveral"
        class="bk-button bk-is-small bk-is-fullwidth"
        data-test="agent-ask-question-back"
        :disabled="step === 0"
        @click="show(step - 1)"
      >
        <Icon name="bk_mdi_arrow_back" />
        {{ $t('aiAgentAskQuestionBack', 'Back') }}
      </button>
      <button
        v-if="!isLast"
        class="bk-button bk-is-small bk-is-fullwidth"
        data-test="agent-ask-question-next"
        :disabled="!isCurrentAnswered"
        @click="show(step + 1)"
      >
        {{ $t('aiAgentAskQuestionNext', 'Next') }}
        <Icon name="bk_mdi_arrow_forward" />
      </button>
      <button
        v-else
        class="bk-button bk-is-small bk-scheme-lime bk-is-fullwidth"
        data-test="agent-ask-question-confirm"
        :disabled="!isAllAnswered"
        @click="confirm"
      >
        <Icon name="bk_mdi_check" />
        {{ $t('aiAgentConfirm', 'Confirm') }}
      </button>
    </template>
  </ToolCard>
</template>

<script lang="ts" setup>
import { ref, computed, onMounted, useBlokkli } from '#imports'
import { Icon } from '#blokkli/editor/components'
import ToolCard from '../../features/agent/Panel/ToolCard/index.vue'
import Question from './Question/index.vue'
import type { McpToolContext } from '#blokkli/agent/app/types'
import type { AskQuestionParams, AskQuestionResult } from './index'
import { answered, blankAnswer, isAnswered, type Given } from './answer'

const props = defineProps<{
  context: McpToolContext
  params: AskQuestionParams
}>()

const emit = defineEmits<{
  (e: 'done', result: AskQuestionResult): void
}>()

const { $t, eventBus } = useBlokkli()

/** The question in view: the user answers one at a time. */
const step = ref(0)

/** What the user gave so far, per question. Going back keeps it. */
const given = ref<Given[]>(props.params.questions.map(blankAnswer))

const current = computed(() => props.params.questions[step.value]!)

const currentGiven = computed({
  get: () => given.value[step.value] ?? blankAnswer(),
  set: (value: Given) => {
    given.value[step.value] = value
  },
})

const hasSeveral = computed(() => props.params.questions.length > 1)
const isLast = computed(() => step.value === props.params.questions.length - 1)

const isCurrentAnswered = computed(() =>
  isAnswered(current.value, currentGiven.value),
)

const isAllAnswered = computed(() =>
  props.params.questions.every((question, index) =>
    isAnswered(question, given.value[index] ?? blankAnswer()),
  ),
)

/** Shows a question, and on the page the paragraphs it is about. */
function show(index: number) {
  step.value = index
  const uuids = props.params.questions[index]?.paragraphUuids
  if (uuids?.length) {
    eventBus.emit('select', uuids)
    eventBus.emit('scrollSelectionIntoView', { inView: 'some' })
  }
}

onMounted(() => show(0))

function confirm() {
  emit('done', answered(props.params.questions, given.value))
}

function cancel() {
  emit('done', { answers: null, label: $t('aiAgentCancelled', 'Cancelled') })
}
</script>
