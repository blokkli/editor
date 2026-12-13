<template>
  <div
    class="h-full overflow-auto"
    data-test="composition-editor"
    @wheel.passive.stop
  >
    <div class="flex flex-col gap-20 p-20">
      <SelectionTable
        v-if="inputs.length"
        class="bk-composition-texts"
        data-test="composition-texts"
        :total-count="inputs.length"
      >
        <template #header>
          <th class="w-[1%]">{{ $t('compositionTextsKey', 'Key') }}</th>
          <th v-if="isTranslation" class="w-[50%]">
            {{ languageName(sourceLanguage) }}
          </th>
          <th :class="isTranslation ? 'w-[50%]' : ''">
            {{ languageName(language) }}
          </th>
        </template>
        <template #body>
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
            :placeholder="sourceTexts[input.name] ?? ''"
            :source="
              isTranslation ? (sourceTexts[input.name] ?? '') : undefined
            "
            :changed="values[input.name] !== (start[input.name] ?? '')"
            :outdated="outdatedNames.has(input.name)"
            :confirmed="confirmed.has(input.name)"
            :is-open="openName === input.name"
            :problem="problems[input.name]"
            @update:model-value="values[input.name] = $event"
            @open="openName = input.name"
            @close="openName = null"
            @confirm="confirmed.add(input.name)"
            @unconfirm="confirmed.delete(input.name)"
          />
        </template>
      </SelectionTable>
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
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import { getValueTranslationState } from '#blokkli/editor/helpers/translations'
import SelectionTable from '#blokkli/editor/features/translations/SelectionTable/index.vue'
import type { StoredComposition } from '../../shared/format'
import {
  textsToSave,
  startValues,
  textProblems,
  type TextInput,
  type TextProblem,
} from '../textChanges'
import Source from './Source/index.vue'
import Text from './Text/index.vue'

// A composition's texts, in the current language: also those without an
// element on the page (an attribute, a closed tab's), as a table. In a
// translation, the source's texts are beside them, and an outdated text is
// marked. The overlay saves the changed ones on close, in one batch, with
// those confirmed as still correct. In editing mode, the source follows, for
// who may write compositions.
const props = defineProps<{
  data: StoredComposition | null
  uuid: string
  optionKey: string
}>()

const { $t, adapter, state, types, blocks, fieldValue, permissions, context } =
  useBlokkli()

const host = computed<EntityContext>(() => ({
  type: itemEntityType,
  uuid: props.uuid,
  bundle: blocks.getBlock(props.uuid)?.bundle ?? '',
}))

const isTranslation = state.editMode.value === 'translating'
const sourceLanguage = state.translation.value.sourceLanguage || null
const language = context.value.language

/** A language's name for a column's heading. */
function languageName(id: string | null): string {
  return (
    state.translation.value.availableLanguages?.find((l) => l.id === id)
      ?.name ??
    id ??
    ''
  )
}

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

// The source's texts, beside a translation's and shown where its input is
// empty: what the page shows for it. A missing text's row already has it.
const sourceTexts = reactive<Record<string, string>>(
  isTranslation
    ? Object.fromEntries(
        rows
          .filter((row) => row.langcode === sourceLanguage)
          .map((row) => [row.fieldName, row.value]),
      )
    : {},
)

/** The translation's texts as the adapter loads them, by field name. */
const targetRows = reactive<Record<string, TextFieldValue>>({})

/** The texts confirmed as still correct, by field name. */
const confirmed = reactive(new Set<string>())

const openName = ref<string | null>(null)
const problems = ref<Record<string, TextProblem>>({})

/** The field names of the translation's outdated texts. */
const outdatedNames = computed(() => {
  const isBlockOutdated =
    blocks.getBlock(props.uuid)?.outdatedTranslations.includes(language) ??
    false
  return new Set(
    Object.values(targetRows)
      .filter(
        (row) =>
          getValueTranslationState(
            { value: sourceTexts[row.fieldName] ?? '' },
            row,
            language,
            isBlockOutdated,
          ) === 'outdated',
      )
      .map((row) => row.fieldName),
  )
})

/**
 * Loads the source's texts and the translation's: the edit state has neither
 * the source's own texts nor whether a text is outdated.
 */
async function loadTranslation() {
  if (
    !isTranslation ||
    !sourceLanguage ||
    !adapter.loadTextFieldValuesForLanguage
  ) {
    return
  }
  const isOwn = (row: TextFieldValue) =>
    row.entityType === itemEntityType && row.uuid === props.uuid
  const [source, target] = await Promise.allSettled([
    adapter.loadTextFieldValuesForLanguage(sourceLanguage),
    adapter.loadTextFieldValuesForLanguage(language),
  ])
  // Without them, the inputs have no placeholder and no text is marked.
  if (source.status === 'fulfilled') {
    for (const row of source.value.filter(isOwn)) {
      sourceTexts[row.fieldName] = row.value
    }
  }
  if (target.status === 'fulfilled') {
    for (const row of target.value.filter(isOwn)) {
      targetRows[row.fieldName] = row
    }
  }
}

onMounted(loadTranslation)

/**
 * Saves the changed texts and the confirmed ones in one batch; nothing when
 * there are none. Texts that can't be saved keep the overlay open, marked.
 */
async function save(): Promise<boolean> {
  const toSave = textsToSave(inputs.value, start, values, confirmed)
  if (!toSave.length) {
    return true
  }
  problems.value = textProblems(inputs.value, toSave, isTranslation)
  if (Object.keys(problems.value).length) {
    return false
  }
  openName.value = null
  return state.mutateWithLoadingState(
    () =>
      adapter.updateFieldValueBatched!({
        items: toSave.map(({ fieldName, value }) => ({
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

<style lang="postcss">
.bk-composition-texts .bk-csv-table td {
  /* The values wrap, and the inputs take the column's width. */
  max-width: none;
}
</style>
