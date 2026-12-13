<template>
  <tr
    :data-test="'composition-text-' + textKey"
    :data-test-text-key="textKey"
    :data-test-invalid="!!problem"
    :data-test-read-only="readOnly"
    :data-test-changed="changed"
    :data-test-outdated="isMarkedOutdated"
    :data-test-confirmed="isMarkedConfirmed"
  >
    <td class="align-top whitespace-nowrap">
      <label :for="id" class="block pt-[12px] text-mono-700">{{ label }}</label>
    </td>

    <td
      v-if="source !== undefined"
      class="align-top"
      data-test="composition-text-source"
    >
      <!-- eslint-disable vue/no-v-html -- the text, sanitised -->
      <div
        v-if="markup"
        class="bk-composition-text-markup pt-[12px]"
        v-html="sourceHtml"
      />
      <!-- eslint-enable vue/no-v-html -->
      <div v-else class="pt-[12px] whitespace-pre-wrap" v-text="source" />
    </td>

    <td
      class="align-top bk-has-row-actions"
      :class="{ 'bk-is-editing': isOpen }"
    >
      <div class="flex items-start gap-10">
        <div class="flex-1 min-w-0">
          <FlexTextarea
            v-if="!markup"
            :id
            v-model="modelValue"
            data-test="composition-text-input"
            textarea-class
            :placeholder
            :disabled="readOnly"
            :max-height="300"
          />
          <div
            v-else-if="isOpen"
            class="flex flex-col gap-10"
            data-test="composition-text-frame"
          >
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
          <!-- eslint-disable vue/no-v-html -- the text, sanitised, its links as text -->
          <div
            v-else-if="!readOnly"
            :id
            role="button"
            tabindex="0"
            class="bk-composition-text-markup bg-white border border-mono-400 rounded p-10 text-base cursor-pointer hover:border-mono-600 focus-visible:outline-none focus-visible:border-scheme-dark"
            :class="{ 'text-mono-500': !modelValue }"
            :data-test="'composition-text-edit-' + textKey"
            :aria-label="$t('compositionTextEdit', 'Edit')"
            @click="open"
            @keydown.enter.prevent="open"
            @keydown.space.prevent="open"
            v-html="previewHtml"
          />
          <div
            v-else
            :id
            class="bk-composition-text-markup border border-mono-300 rounded p-10 text-base"
            :class="{ 'text-mono-500': !modelValue }"
            v-html="previewHtml"
          />
          <!-- eslint-enable vue/no-v-html -->
          <p v-if="problemText" class="pt-5 text-red-normal">
            {{ problemText }}
          </p>
        </div>

        <div
          v-if="isMarkedOutdated || isMarkedConfirmed"
          class="flex items-center gap-5 shrink-0 min-h-30"
        >
          <Pill
            v-if="isMarkedOutdated"
            data-test="composition-text-outdated"
            :text="$t('translationsOutdated', 'Outdated')"
          />
          <ButtonAction
            v-if="isMarkedOutdated && !readOnly"
            icon="bk_mdi_check"
            data-test="composition-text-confirm"
            :label="$t('compositionTextConfirm', 'Mark as still correct')"
            @click="$emit('confirm')"
          />
          <Pill
            v-if="isMarkedConfirmed"
            data-test="composition-text-confirmed"
            :text="$t('compositionTextConfirmed', 'Still correct')"
          />
          <ButtonAction
            v-if="isMarkedConfirmed"
            icon="bk_mdi_undo"
            data-test="composition-text-confirm-undo"
            :label="$t('undo', 'Undo')"
            @click="$emit('unconfirm')"
          />
        </div>
      </div>
    </td>
  </tr>
</template>

<script lang="ts" setup>
import { computed, useBlokkli, useTemplateRef } from '#imports'
import { ButtonAction, FlexTextarea, Pill } from '#blokkli/editor/components'
import { parseHtmlDocument, sanitizeHtml } from '#blokkli/editor/helpers/html'
import InputFrame from '#blokkli/editor/features/editable-field/Overlay/Frame/index.vue'
import type { EntityContext } from '#blokkli/types'
import type { TextProblem } from '../../textChanges'

// A text of the composition as a row of the overlay's table: its key, the
// source's text when translating, and its value. A markup text shows its text,
// which opens Drupal's frame in its place.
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
  /** The source's text in a column of its own; none outside a translation. */
  source?: string
  /** The value differs from what the input started with. */
  changed: boolean
  /** The translation of the text is outdated. */
  outdated: boolean
  /** The text is confirmed as still correct: saved as it is. */
  confirmed: boolean
  isOpen: boolean
  problem?: TextProblem
}>()

const emit = defineEmits<{
  open: []
  close: []
  confirm: []
  unconfirm: []
}>()

const modelValue = defineModel<string>({ required: true })

const { $t } = useBlokkli()

const id = computed(() => 'composition-text-' + props.textKey)

const frame = useTemplateRef('frame')

// A changed text is saved, which makes it up to date as well.
const isMarkedOutdated = computed(
  () => props.outdated && !props.changed && !props.confirmed,
)
const isMarkedConfirmed = computed(() => props.confirmed && !props.changed)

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

/**
 * The markup text as its preview shows it, the whole of which opens the
 * frame: its links are text, so that a click on one opens the frame too.
 */
const previewHtml = computed(() => {
  const doc = parseHtmlDocument(
    sanitizeHtml(modelValue.value || props.placeholder, 'richText'),
  )
  for (const link of doc.body.querySelectorAll('a')) {
    const text = doc.createElement('span')
    text.className = 'bk-composition-text-link'
    text.append(...link.childNodes)
    link.replaceWith(text)
  }
  return doc.body.innerHTML
})

const sourceHtml = computed(() => sanitizeHtml(props.source ?? '', 'richText'))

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

  a,
  .bk-composition-text-link {
    @apply underline;
  }
}
</style>
