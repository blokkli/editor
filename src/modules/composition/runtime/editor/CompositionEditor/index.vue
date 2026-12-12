<template>
  <div
    class="h-full overflow-auto"
    data-test="composition-editor"
    @wheel.passive.stop
  >
    <div class="flex flex-col gap-20 p-20 max-w-[960px]">
      <div
        v-if="inputs.length"
        class="flex flex-col gap-20"
        data-test="composition-texts"
      >
        <Text
          v-for="input in inputs"
          :key="input.name"
          :model-value="values[input.name] ?? ''"
          :name="input.name"
          :text-key="input.key"
          :label="input.label"
          :markup="input.markup"
          :read-only="input.readOnly"
          :host
          :placeholder="placeholders[input.name] ?? ''"
          :changed="values[input.name] !== (start[input.name] ?? '')"
          :is-open="openName === input.name"
          :problem="problems[input.name]"
          @update:model-value="values[input.name] = $event"
          @open="openName = input.name"
          @close="openName = null"
        />
      </div>
      <p v-else class="text-sm text-mono-700">
        {{ $t('compositionNoTexts', 'This composition has no texts.') }}
      </p>

      <details
        v-if="showSource"
        class="border-t border-mono-300 pt-20"
        data-test="composition-source"
      >
        <summary class="cursor-pointer font-semibold text-sm">
          {{ $t('compositionSource', 'Source') }}
        </summary>
        <div class="pt-10">
          <Source :data :uuid :option-key />
        </div>
      </details>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, reactive, ref, useBlokkli } from '#imports'
import { itemEntityType } from '#blokkli-build/config'
import { splitFieldName } from '../../../../../global/helpers/textFieldName'
import type { EntityContext } from '#blokkli/types'
import type { StoredComposition } from '../../shared/format'
import {
  changedTexts,
  startValues,
  textProblems,
  type TextInput,
  type TextProblem,
} from '../textChanges'
import Source from './Source/index.vue'
import Text from './Text/index.vue'

// A composition's texts, in the current language: also those without an
// element on the page (an attribute, a closed tab's). The overlay saves the
// changed ones on close, in one batch. In editing mode, the source follows,
// for who may write compositions.
const props = defineProps<{
  data: StoredComposition | null
  uuid: string
  optionKey: string
}>()

const { $t, adapter, state, types, blocks, fieldValue, permissions } =
  useBlokkli()

const host = computed<EntityContext>(() => ({
  type: itemEntityType,
  uuid: props.uuid,
  bundle: blocks.getBlock(props.uuid)?.bundle ?? '',
}))

const isTranslation = state.editMode.value === 'translating'
const sourceLanguage = state.translation.value.sourceLanguage || null

const showSource = computed(
  () =>
    state.editMode.value === 'editing' &&
    permissions.hasPermission('write_compositions'),
)

type Input = TextInput & { key: string; label: string; markup: boolean }

// The texts of the composition, in the order of its tree.
const inputs = computed<Input[]>(() =>
  types.getEditableFields(host.value).flatMap((field): Input[] => {
    const { key } = splitFieldName(field.name)
    if (key === null) return []
    const markup = field.type === 'frame'
    const readOnly =
      !!field.readOnly ||
      !permissions.canEditFieldValue(host.value, field.name) ||
      !adapter.updateFieldValueBatched ||
      (markup && !adapter.buildEditableFrameUrl)
    return [
      {
        name: field.name,
        key,
        label: field.label,
        markup,
        readOnly,
        maxLength: field.maxLength,
      },
    ]
  }),
)

const rows = fieldValue
  .getTextFieldValues()
  .filter((row) => row.entityType === itemEntityType && row.uuid === props.uuid)

const start = startValues(rows, isTranslation ? sourceLanguage : null)
const values = reactive<Record<string, string>>(
  Object.fromEntries(inputs.value.map((v) => [v.name, start[v.name] ?? ''])),
)

// The source's texts, shown where a translation's input is empty: what the
// page shows for it. A missing text's row already has it.
const placeholders = reactive<Record<string, string>>(
  isTranslation
    ? Object.fromEntries(
        rows
          .filter((row) => row.langcode === sourceLanguage)
          .map((row) => [row.fieldName, row.value]),
      )
    : {},
)

const openName = ref<string | null>(null)
const problems = ref<Record<string, TextProblem>>({})

async function loadPlaceholders() {
  if (
    !isTranslation ||
    !sourceLanguage ||
    !adapter.loadTextFieldValuesForLanguage
  ) {
    return
  }
  try {
    const source = await adapter.loadTextFieldValuesForLanguage(sourceLanguage)
    for (const row of source) {
      if (row.entityType === itemEntityType && row.uuid === props.uuid) {
        placeholders[row.fieldName] = row.value
      }
    }
  } catch {
    // Without them, the inputs have no placeholder.
  }
}

onMounted(loadPlaceholders)

/**
 * Saves the changed texts in one batch; nothing when none changed. Texts that
 * can't be saved keep the overlay open, marked.
 */
async function save(): Promise<boolean> {
  const changed = changedTexts(inputs.value, start, values)
  if (!changed.length) {
    return true
  }
  problems.value = textProblems(inputs.value, changed, isTranslation)
  if (Object.keys(problems.value).length) {
    return false
  }
  openName.value = null
  return state.mutateWithLoadingState(
    () =>
      adapter.updateFieldValueBatched!({
        items: changed.map(({ fieldName, value }) => ({
          uuid: props.uuid,
          fieldName,
          fieldValue: value,
        })),
        entityItems: [],
      }),
    $t('compositionTextsSaveError', 'The texts could not be saved.'),
  )
}

defineExpose({
  /** The option's value: the editor changes texts, not the option. */
  getData(): StoredComposition | null {
    return props.data
  },
  save,
})
</script>
