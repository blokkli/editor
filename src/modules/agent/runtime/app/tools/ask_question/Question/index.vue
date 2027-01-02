<template>
  <div>
    <!-- Text, not a title: the question has what the agent found, too. -->
    <p
      class="px-10 pt-10 text-sm text-mono-950 whitespace-pre-line break-words"
      data-test="agent-ask-question-text"
    >
      {{ question }}
    </p>

    <div class="p-10 bk-agent-tool-question-list">
      <FormCheckboxes
        v-if="multiSelect"
        :id
        v-model="pickedSeveral"
        :options="choices"
        class="bk-agent-tool-question-options"
      />

      <template v-else>
        <FormRadio
          :id
          v-model="pickedOne"
          :options="radioOptions"
          class="bk-agent-tool-question-options"
        />
        <div v-if="given.ownAnswer !== null" class="px-10 py-5">
          <textarea
            ref="ownAnswerField"
            v-model="ownAnswer"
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
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, useBlokkli, useTemplateRef } from '#imports'
import { FormRadio, FormCheckboxes } from '#blokkli/editor/components'
import type { Given } from '../answer'

const OTHER_VALUE = '__other__'

const props = defineProps<{
  /** The id of the inputs' group: one per question of the card. */
  id: string
  question: string
  options: { label: string; description?: string }[]
  multiSelect?: boolean
}>()

const given = defineModel<Given>({ required: true })

const { $t } = useBlokkli()

const ownAnswerField = useTemplateRef('ownAnswerField')

// An option has no id: in the form, its key is its position.
const choices = computed(() =>
  props.options.map((option, index) => ({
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

const pickedOne = computed({
  get: () =>
    given.value.ownAnswer !== null
      ? OTHER_VALUE
      : String(given.value.picked[0] ?? ''),
  set: (value: string) => {
    if (value !== OTHER_VALUE) {
      given.value = { picked: [Number(value)], ownAnswer: null }
      return
    }
    given.value = { picked: [], ownAnswer: '' }
    nextTick(() => ownAnswerField.value?.focus())
  },
})

const pickedSeveral = computed({
  get: () => given.value.picked.map(String),
  set: (values: string[]) => {
    given.value = { picked: values.map(Number), ownAnswer: null }
  },
})

const ownAnswer = computed({
  get: () => given.value.ownAnswer ?? '',
  set: (text: string) => {
    given.value = { picked: [], ownAnswer: text }
  },
})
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
