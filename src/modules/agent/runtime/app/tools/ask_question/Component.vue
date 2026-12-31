<template>
  <ToolCard
    icon="bk_mdi_help"
    :title="params.question"
    data-test="agent-ask-question"
    @cancel="cancel"
  >
    <div class="p-10 bk-agent-tool-question-list">
      <FormCheckboxes
        v-if="params.multiSelect"
        id="ask-question"
        v-model="selectedMulti"
        :options="choices"
        class="bk-agent-tool-question-options"
      />

      <template v-else>
        <FormRadio
          id="ask-question"
          v-model="selectedSingle"
          :options="radioOptions"
          class="bk-agent-tool-question-options"
        />
        <div v-if="isOtherSelected" class="px-10 py-5">
          <textarea
            ref="otherTextarea"
            v-model="otherText"
            class="bk-form-input bk-is-small mt-10"
            data-test="agent-ask-question-own-answer"
            :rows="2"
            :placeholder="
              $t('aiAgentAskQuestionOtherPlaceholder', 'Type your answer', {
                more: true,
              })
            "
          />
        </div>
      </template>
    </div>

    <template #actions>
      <button
        class="bk-button bk-is-small bk-scheme-lime bk-is-fullwidth"
        data-test="agent-ask-question-confirm"
        :disabled="!hasSelection"
        @click="confirm"
      >
        <Icon name="bk_mdi_check" />
        {{ $t('aiAgentConfirm', 'Confirm') }}
      </button>
    </template>
  </ToolCard>
</template>

<script lang="ts" setup>
import {
  ref,
  computed,
  watch,
  nextTick,
  onMounted,
  useBlokkli,
  useTemplateRef,
} from '#imports'
import { Icon, FormRadio, FormCheckboxes } from '#blokkli/editor/components'
import ToolCard from '../../features/agent/Panel/ToolCard/index.vue'
import type { McpToolContext } from '#blokkli/agent/app/types'
import type { AskQuestionParams, AskQuestionResult } from './index'
import { pickedAnswer, typedAnswer } from './answer'

const OTHER_VALUE = '__other__'

const props = defineProps<{
  context: McpToolContext
  params: AskQuestionParams
}>()

const emit = defineEmits<{
  (e: 'done', result: AskQuestionResult): void
}>()

const { $t, eventBus } = useBlokkli()

onMounted(() => {
  if (props.params.paragraphUuids?.length) {
    eventBus.emit('select', props.params.paragraphUuids)
    eventBus.emit('scrollSelectionIntoView', { inView: 'some' })
  }
})

const selectedSingle = ref<string>('')
const selectedMulti = ref<string[]>([])
const otherText = ref('')
const otherTextarea = useTemplateRef('otherTextarea')

// An option has no id: in the form, its key is its position.
const choices = computed(() =>
  props.params.options.map((option, index) => ({
    ...option,
    value: String(index),
  })),
)

const radioOptions = computed(() => [
  ...choices.value,
  {
    value: OTHER_VALUE,
    label: $t('aiAgentAskQuestionOther', 'None of the above'),
  },
])

const isOtherSelected = computed(() => selectedSingle.value === OTHER_VALUE)

watch(isOtherSelected, (isOther) => {
  if (isOther) {
    nextTick(() => {
      otherTextarea.value?.focus()
    })
  }
})

const hasSelection = computed(() => {
  if (props.params.multiSelect) {
    return selectedMulti.value.length > 0
  }
  if (isOtherSelected.value) {
    return otherText.value.trim().length > 0
  }
  return selectedSingle.value !== ''
})

function confirm() {
  if (props.params.multiSelect) {
    emit('done', pickedAnswer(props.params, selectedMulti.value.map(Number)))
  } else if (isOtherSelected.value) {
    emit('done', typedAnswer(props.params.question, otherText.value))
  } else {
    emit('done', pickedAnswer(props.params, [Number(selectedSingle.value)]))
  }
}

function cancel() {
  emit('done', { selected: null, label: $t('aiAgentCancelled', 'Cancelled') })
}
</script>

<style lang="postcss">
.bk-agent-tool-question-list {
  .bk-radio,
  .bk-checkbox {
    input + span {
      @apply text-sm;
    }
  }
}

.bk-agent-tool-question-options {
  > div {
    @apply grid gap-5;
  }
}
</style>
