<template>
  <div
    class="flex flex-col gap-5"
    :data-test="'composition-text-' + textKey"
    :data-test-invalid="!!problem"
    :data-test-read-only="readOnly"
    :data-test-changed="changed"
  >
    <div class="flex items-center gap-10">
      <label :for="id" class="bk-form-label">{{ label }}</label>
      <button
        v-if="markup && !readOnly && !isOpen"
        type="button"
        class="bk-button bk-is-small ml-auto"
        :data-test="'composition-text-edit-' + textKey"
        @click="open"
      >
        {{ $t('compositionTextEdit', 'Edit') }}
      </button>
    </div>

    <template v-if="!markup">
      <FlexTextarea
        :id
        v-model="modelValue"
        data-test="composition-text-input"
        textarea-class
        :placeholder
        :disabled="readOnly"
        :max-height="300"
      />
    </template>

    <div v-else-if="isOpen" class="flex flex-col gap-10">
      <div class="border border-mono-300 bg-white">
        <InputFrame
          ref="frame"
          :model-value
          type="frame"
          :field-name="name"
          :host
          :initial-height="300"
          :is-fullscreen="false"
          @update:model-value="modelValue = $event"
          @ready="onFrameReady"
        />
      </div>
      <div class="flex gap-10">
        <button
          type="button"
          class="bk-button bk-scheme-accent bk-is-small"
          data-test="composition-text-done"
          @click="$emit('close')"
        >
          {{ $t('compositionTextDone', 'Done') }}
        </button>
        <button
          type="button"
          class="bk-button bk-is-small"
          data-test="composition-text-cancel"
          @click="cancel"
        >
          {{ $t('cancel', 'Cancel') }}
        </button>
      </div>
    </div>

    <!-- eslint-disable vue/no-v-html -- the text, sanitised -->
    <div
      v-else
      :id
      class="bk-composition-text-markup border border-mono-300 rounded p-10 text-sm"
      :class="{ 'text-mono-500': !modelValue }"
      v-html="markupHtml"
    />
    <!-- eslint-enable vue/no-v-html -->

    <p v-if="problemText" class="text-sm text-red-normal">
      {{ problemText }}
    </p>
  </div>
</template>

<script lang="ts" setup>
import { computed, useBlokkli, useTemplateRef } from '#imports'
import { FlexTextarea } from '#blokkli/editor/components'
import { sanitizeHtml } from '#blokkli/editor/helpers/html'
import InputFrame from '#blokkli/editor/features/editable-field/Overlay/Frame/index.vue'
import type { EntityContext } from '#blokkli/types'
import type { TextProblem } from '../../textChanges'

const props = defineProps<{
  /** The text's field name, `<field>:<key>`. */
  name: string
  textKey: string
  label: string
  markup: boolean
  readOnly: boolean
  host: EntityContext
  /** The source's text, shown when the input is empty. */
  placeholder: string
  /** The value differs from what the input started with. */
  changed: boolean
  isOpen: boolean
  problem?: TextProblem
}>()

const emit = defineEmits<{
  open: []
  close: []
}>()

const modelValue = defineModel<string>({ required: true })

const { $t } = useBlokkli()

const id = computed(() => 'composition-text-' + props.textKey)

const frame = useTemplateRef('frame')

// The value before the frame opened: its edits reach the value at once, so
// that closing the overlay with the frame open keeps them; Cancel undoes
// them.
let valueAtOpen = ''

function open() {
  valueAtOpen = modelValue.value
  emit('open')
}

function cancel() {
  modelValue.value = valueAtOpen
  emit('close')
}

/**
 * The frame loads the stored text by itself (a translation's missing text:
 * the source's). Only a value changed before gets pushed: it reports what
 * it gets back, so an untouched frame changes nothing.
 */
function onFrameReady() {
  if (props.changed) {
    frame.value?.setValue(modelValue.value)
  }
}

const markupHtml = computed(() =>
  sanitizeHtml(modelValue.value || props.placeholder, 'richText'),
)

const problemText = computed(() => {
  switch (props.problem) {
    case 'empty':
      return $t('compositionTextEmpty', 'The text cannot be empty.')
    case 'tooLong':
      return $t('compositionTextTooLong', 'The text is too long.')
  }
  return ''
})
</script>

<style lang="postcss">
.bk-composition-text-markup {
  p,
  ul,
  ol,
  h2,
  h3,
  h4 {
    @apply my-10 first:mt-0 last:mb-0;
  }

  ul {
    @apply list-disc pl-20;
  }

  ol {
    @apply list-decimal pl-20;
  }

  a {
    @apply underline;
  }
}
</style>
