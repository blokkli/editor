<template>
  <DialogModal
    id="translations-translate"
    :title="$t('translationsTranslateDialogTitle', 'Translate texts')"
    icon="bk_mdi_translate"
    :width="1800"
    mono
    @cancel="$emit('close')"
  >
    <PanelSection
      v-if="!isLoading && sourceValues.length"
      :title="$t('filter', 'Filter')"
      padded
    >
      <div class="flex items-center gap-20">
        <FormToggle
          v-model="onlyOutdated"
          data-test="translations-batch-only-outdated"
          :label="
            $t('translationsCsvOnlyOutdated', 'Only outdated translations')
          "
        />
        <FormToggle
          v-model="onlyUntranslated"
          data-test="translations-batch-only-missing"
          :label="$t('translationsCsvOnlyMissing', 'Only missing translations')"
        />
      </div>
    </PanelSection>

    <PanelSection
      data-test="translations-batch-fields"
      :title="sourceValues.length ? fieldsTitle : undefined"
      sticky-actions
    >
      <div v-if="isLoading" class="flex items-center justify-center py-60">
        <Loading />
      </div>

      <div
        v-else-if="!sourceValues.length"
        data-test="translations-batch-empty"
        class="py-20 text-center text-mono-500"
      >
        {{
          $t(
            'translationsTranslateNoTexts',
            'No translatable texts found on this page.',
          )
        }}
      </div>

      <SelectionTable
        v-else
        show-selection
        :selected-count="selectedCount"
        :total-count="filteredValues.length"
        @toggle-all="toggleAll"
      >
        <template #header>
          <th>{{ sourceLangName }}</th>
          <th v-if="hasTranslated">
            {{ targetLangName }}
          </th>
          <th v-else>
            {{
              $t(
                'translationsTranslateCurrentColumn',
                'Current translation (@language)',
              ).replace('@language', targetLangName)
            }}
          </th>
        </template>
        <template #body>
          <tr
            v-for="item in filteredValues"
            :key="item.key"
            data-test="translations-batch-row"
            :data-test-key="item.key"
          >
            <td>
              <div class="bk-checkbox">
                <input
                  type="checkbox"
                  data-test="translations-batch-row-checkbox"
                  :checked="selected[item.key]"
                  @change="selected[item.key] = !selected[item.key]"
                />
                <span class="mt-0! before:mt-0!" />
              </div>
            </td>
            <td v-text="stripHtml(item.value)" />
            <td
              class="bk-has-row-actions"
              :class="{ 'bk-is-editing': editingKey === item.key }"
            >
              <Editor
                v-if="editingKey === item.key"
                :uuid="item.uuid"
                :field-name="item.fieldName"
                :entity-type="item.entityType"
                :entity-bundle="item.entityBundle"
                :seed="editorSeed"
                :config-type="editorConfigType"
                @save="onEditorSave(item, $event)"
                @cancel="editingKey = null"
              />
              <div v-else>
                <div class="flex items-start gap-10">
                  <div class="flex-1 min-w-0">
                    <DiffValue
                      v-if="effectiveValue(item) !== undefined"
                      :before="currentValues.get(item.key) || ''"
                      :after="effectiveValue(item)!"
                      :plain="item.fieldType === 'plain'"
                      :after-only="
                        !currentValues.get(item.key) ||
                        currentValues.get(item.key) === item.value
                      "
                    />
                    <span
                      v-else-if="hasOwnValue(item)"
                      data-test="translations-batch-row-current"
                      v-text="stripHtml(currentValues.get(item.key)!)"
                    />
                    <span v-else class="text-mono-400 italic">&mdash;</span>
                  </div>
                  <div class="flex items-center gap-5 shrink-0 relative">
                    <Pill
                      v-if="translationState(item) === 'outdated'"
                      data-test="translations-batch-row-outdated"
                      :text="$t('translationsOutdated', 'Outdated')"
                    />
                    <Pill
                      v-if="editedTranslations.has(item.key)"
                      data-test="translations-batch-edited"
                      :text="
                        $t('translationsEditedManually', 'Manually edited')
                      "
                    />
                    <ButtonAction
                      v-if="editedTranslations.has(item.key)"
                      icon="bk_mdi_undo"
                      data-test="translations-batch-edit-reset"
                      :label="
                        $t(
                          'translationsEditReset',
                          'Discard manual translation',
                        )
                      "
                      @click="editedTranslations.delete(item.key)"
                    />
                    <ButtonAction
                      v-if="
                        !editedTranslations.has(item.key) &&
                        translations.has(item.key) &&
                        !discardedProposals.has(item.key)
                      "
                      icon="bk_mdi_close"
                      data-test="translations-batch-discard"
                      :label="
                        $t('translationsDiscardProposal', 'Discard suggestion')
                      "
                      @click="discardedProposals.add(item.key)"
                    />
                    <ButtonAction
                      v-if="
                        !editedTranslations.has(item.key) &&
                        discardedProposals.has(item.key)
                      "
                      icon="bk_mdi_undo"
                      data-test="translations-batch-restore"
                      :label="
                        $t('translationsRestoreProposal', 'Restore suggestion')
                      "
                      @click="discardedProposals.delete(item.key)"
                    />
                    <ButtonAction
                      v-if="editConfigFor(item)"
                      icon="bk_mdi_edit"
                      data-test="translations-batch-edit"
                      :label="$t('editTranslation', 'Edit translation')"
                      @click="openEditor(item)"
                    />
                  </div>
                </div>
                <RowError
                  v-if="rowError(item)"
                  :message="rowError(item)!"
                  :reveal="item.key === firstRefusedKey"
                />
              </div>
            </td>
          </tr>
        </template>
      </SelectionTable>

      <template v-if="!isLoading && sourceValues.length" #actions>
        <PanelAction
          data-test="translations-batch-request"
          icon="bk_mdi_translate"
          :disabled="!selectedCount || isTranslating"
          :title="requestButtonLabel"
          @click="requestTranslations"
        />
      </template>
    </PanelSection>

    <template v-if="errorMessage" #pre-footer>
      <div
        class="text-red-normal text-sm"
        data-test="translations-batch-error"
        v-text="errorMessage"
      />
    </template>

    <template #footer>
      <button
        class="bk-button bk-scheme-accent"
        data-test="translations-batch-apply"
        :disabled="!pendingCount || isApplying"
        @click="applyTranslations"
      >
        {{ $t('apply', 'Apply') }}
      </button>
      <FormToggle
        v-model="markUpToDate"
        class="h-auto!"
        :label="$t('translationsMarkUpToDate', 'Mark as up-to-date')"
      />
    </template>
  </DialogModal>
</template>

<script lang="ts" setup>
import { ref, computed, useBlokkli, onMounted } from '#imports'
import {
  ButtonAction,
  DialogModal,
  DiffValue,
  FormToggle,
  Loading,
  Pill,
} from '#blokkli/editor/components'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import PanelSection from '#blokkli/editor/components/Panel/Section/index.vue'
import PanelAction from '#blokkli/editor/components/Panel/Action/index.vue'
import SelectionTable from '../SelectionTable/index.vue'
import RowError from '../RowError/index.vue'
import { parseHtml } from '#blokkli/editor/helpers/html'
import { getViolationText, matchViolationsToTexts } from '../violations'
import {
  getValueTranslationState,
  type ValueTranslationState,
} from '#blokkli/editor/helpers/translations'
import Editor from './Editor/index.vue'

const emit = defineEmits<{
  close: []
}>()

const { adapter, $t, state, context, blocks, types, permissions, fieldValue } =
  useBlokkli()

type SourceItem = TextFieldValue & { key: string }

const sourceValues = ref<SourceItem[]>([])
/** The target language's values, by key. */
const targetValues = ref<Map<string, TextFieldValue>>(new Map())
const translations = ref<Map<string, string>>(new Map())
const editedTranslations = ref<Map<string, string>>(new Map())
const discardedProposals = ref<Set<string>>(new Set())
const editingKey = ref<string | null>(null)
const editorSeed = ref('')
const editorConfigType = ref<'plain' | 'frame'>('plain')
const selected = ref<Record<string, boolean>>({})
const isLoading = ref(true)
const isTranslating = ref(false)
const isApplying = ref(false)
const hasTranslated = ref(false)
const markUpToDate = ref(false)
const errorMessage = ref('')
/**
 * The texts that the backend refused: the value as it was sent, and what the
 * backend said about it.
 */
const refused = ref<Map<string, { value: string; message: string }>>(new Map())
const onlyOutdated = ref(false)
const onlyUntranslated = ref(false)

const sourceLanguage = computed(
  () => state.translation.value.sourceLanguage || 'en',
)
const targetLanguage = computed(() => context.value.language)

const outdatedUuids = computed(() => {
  const lang = targetLanguage.value
  return new Set(
    blocks
      .getAllBlocks()
      .filter((b) => b.outdatedTranslations.includes(lang))
      .map((b) => b.uuid),
  )
})

/**
 * The current translations, by key: the target language's own values. The
 * source's text that a translation lacks is no translation.
 */
const currentValues = computed(() => {
  const map = new Map<string, string>()
  for (const [key, value] of targetValues.value) {
    if (!value.langcode || value.langcode === targetLanguage.value) {
      map.set(key, value.value)
    }
  }
  return map
})

/**
 * Whether the target language has a value of its own: one that isn't a copy of
 * the source's, or a fragment's default that translates the source's.
 */
function hasOwnValue(item: SourceItem): boolean {
  const current = currentValues.value.get(item.key)
  return (
    !!current &&
    (current !== item.value || translationState(item) === 'translated')
  )
}

function translationState(item: SourceItem): ValueTranslationState {
  return getValueTranslationState(
    item,
    targetValues.value.get(item.key),
    targetLanguage.value,
    outdatedUuids.value.has(item.uuid),
  )
}

const filteredValues = computed(() => {
  let items = sourceValues.value

  // A text that the backend refused stays in view, whatever the filters say.
  const isRefused = (item: SourceItem) => rowError(item) !== undefined

  if (onlyOutdated.value) {
    items = items.filter(
      (item) => isRefused(item) || translationState(item) === 'outdated',
    )
  }

  if (onlyUntranslated.value) {
    items = items.filter(
      (item) => isRefused(item) || translationState(item) === 'missing',
    )
  }

  return items
})

/** The first refused text that is shown: its row is brought into view. */
const firstRefusedKey = computed(
  () => filteredValues.value.find((item) => rowError(item) !== undefined)?.key,
)

const selectedCount = computed(
  () => filteredValues.value.filter((item) => selected.value[item.key]).length,
)

const fieldsTitle = computed(
  () =>
    `${selectedCount.value}/${filteredValues.value.length} ` +
    (filteredValues.value.length === 1
      ? $t('translationsTranslateFieldsLabelOne', 'field selected')
      : $t('translationsTranslateFieldsLabel', 'fields selected')),
)

/**
 * Pending changes over ALL rows, ignoring the display filters — a manual
 * edit on a filtered-out row must still be applied.
 */
const pendingCount = computed(
  () =>
    sourceValues.value.filter((item) => effectiveValue(item) !== undefined)
      .length,
)

const requestButtonLabel = computed(() => {
  if (isTranslating.value) {
    return $t('translationsTranslateLoading', 'Translating', { more: true })
  }
  if (selectedCount.value === 1) {
    return $t('translationsTranslateButtonOne', 'Auto-translate 1 field')
  }
  return $t(
    'translationsTranslateButton',
    'Auto-translate @count fields',
  ).replace('@count', selectedCount.value.toString())
})

const sourceLangName = computed(() => {
  const id = sourceLanguage.value
  return (
    state.translation.value.availableLanguages?.find((l) => l.id === id)
      ?.name ?? id
  )
})

const targetLangName = computed(() => {
  const id = targetLanguage.value
  return (
    state.translation.value.availableLanguages?.find((l) => l.id === id)
      ?.name ?? id
  )
})

function toggleAll() {
  const allSelected =
    filteredValues.value.length > 0 &&
    selectedCount.value === filteredValues.value.length
  const newValue = !allSelected
  for (const item of filteredValues.value) {
    selected.value[item.key] = newValue
  }
}

function stripHtml(text: string): string {
  return parseHtml(text).textContent || ''
}

/**
 * The value that would land on apply: manual edit first, then the proposal
 * unless it was discarded.
 */
function effectiveValue(item: SourceItem): string | undefined {
  const edited = editedTranslations.value.get(item.key)
  if (edited !== undefined) {
    return edited
  }
  if (discardedProposals.value.has(item.key)) {
    return undefined
  }
  return translations.value.get(item.key)
}

/**
 * What the backend said about the item's text, for as long as that text is
 * what would be applied: changing or discarding it takes the message away.
 */
function rowError(item: SourceItem): string | undefined {
  const entry = refused.value.get(item.key)
  return entry && entry.value === effectiveValue(item)
    ? entry.message
    : undefined
}

/**
 * Whether and how the item's field can be edited manually. Same routing as
 * the diff approval Edit action: `plain` → textarea, `frame` → backend editor
 * (needs `buildEditableFrameUrl`), `markup`/`table` → not editable.
 */
function editConfigFor(item: SourceItem): 'plain' | 'frame' | null {
  const config = types.getEditableField(
    { type: item.entityType, bundle: item.entityBundle, uuid: item.uuid },
    item.fieldName,
  )
  if (!config) return null
  if (config.type === 'plain') return 'plain'
  if (config.type === 'frame') {
    return adapter.buildEditableFrameUrl ? 'frame' : null
  }
  return null
}

function openEditor(item: SourceItem) {
  const configType = editConfigFor(item)
  if (!configType) return
  // A current value equal to the source text is Drupal's untranslated
  // fallback, not a real translation — start empty in that case.
  const current = currentValues.value.get(item.key)
  editorSeed.value =
    effectiveValue(item) ?? (current && current !== item.value ? current : '')
  editorConfigType.value = configType
  editingKey.value = item.key
}

function onEditorSave(item: SourceItem, value: string) {
  const proposal = translations.value.get(item.key)
  // Reverting to the exact proposal (or clearing a manual-only entry) drops
  // the edit instead of storing a redundant one.
  if (value === proposal || (proposal === undefined && !value.trim())) {
    editedTranslations.value.delete(item.key)
    // Saving the proposal by hand means adopting it again.
    discardedProposals.value.delete(item.key)
  } else {
    editedTranslations.value.set(item.key, value)
  }
  editingKey.value = null
}

async function loadTexts() {
  isLoading.value = true
  errorMessage.value = ''

  try {
    const source = fieldValue.withDefaultTexts(
      await adapter.loadTextFieldValuesForLanguage!(sourceLanguage.value),
      sourceLanguage.value,
    )
    // Only the fields that the user may change.
    sourceValues.value = source
      .filter((v) =>
        permissions.canEditFieldValue(
          { type: v.entityType, bundle: v.entityBundle, uuid: v.uuid },
          v.fieldName,
        ),
      )
      .map((v) => ({
        ...v,
        key: `${v.uuid}:${v.fieldName}`,
      }))

    // Load current translation values.
    const current = fieldValue.withDefaultTexts(
      await adapter.loadTextFieldValuesForLanguage!(targetLanguage.value),
      targetLanguage.value,
    )
    targetValues.value = new Map(
      current.map((v) => [`${v.uuid}:${v.fieldName}`, v]),
    )

    // Preselect only fields that need attention: missing or outdated
    // translations. Everything can still be selected via the header checkbox.
    for (const item of sourceValues.value) {
      selected.value[item.key] = translationState(item) !== 'translated'
    }
  } catch (e: any) {
    errorMessage.value =
      e?.message || $t('translationsLoadTextsError', 'Failed to load texts.')
  } finally {
    isLoading.value = false
  }
}

async function requestTranslations() {
  isTranslating.value = true
  errorMessage.value = ''

  const items = filteredValues.value
    .filter((item) => selected.value[item.key])
    .map((item) => ({
      key: item.key,
      text: item.value,
      isHtml: item.fieldType === 'markup',
      sourceLanguage: sourceLanguage.value,
      targetLanguage: targetLanguage.value,
    }))

  try {
    const response = await adapter.requestTranslation!(items)
    if (!response.success) {
      errorMessage.value =
        response.errors?.join(', ') ||
        $t('translationsRequestFailed', 'Translation request failed.')
      return
    }
    // Merge with earlier proposals so requesting more fields in a second
    // round doesn't lose the first round's results. A fresh proposal also
    // clears a previous discard — asking again means wanting it again.
    const map = new Map(translations.value)
    for (const result of response.data) {
      map.set(result.key, result.translatedText)
      discardedProposals.value.delete(result.key)
    }
    translations.value = map
    hasTranslated.value = true
  } catch (e: any) {
    errorMessage.value =
      e?.message ||
      $t('translationsRequestFailed', 'Translation request failed.')
  } finally {
    isTranslating.value = false
  }
}

async function applyTranslations() {
  const items = sourceValues.value
    .filter((item) => effectiveValue(item) !== undefined)
    .map((item) => {
      const separatorIndex = item.key.indexOf(':')
      return {
        langcode: targetLanguage.value,
        uuid: item.key.substring(0, separatorIndex),
        fieldName: item.key.substring(separatorIndex + 1),
        fieldValue: effectiveValue(item)!,
      }
    })

  if (!items.length) return

  isApplying.value = true
  errorMessage.value = ''
  refused.value = new Map()

  try {
    const response = await state.applyMutationSilently(() =>
      adapter.importTranslationsBatched!({
        items,
        markUpToDate: markUpToDate.value,
      }),
    )
    if (!response?.success) {
      // Rejected: the dialog stays open with its texts, so the ones that are
      // wrong can be corrected. What the backend said goes to the row of each
      // text it is about, and beneath the table if it is about none.
      const { messages, unmatched } = matchViolationsToTexts(
        response?.violations ?? [],
        items.map((item) => ({
          key: `${item.uuid}:${item.fieldName}`,
          langcode: item.langcode,
          value: item.fieldValue,
        })),
      )
      refused.value = new Map(
        [...messages].map(([text, message]) => [
          text.key,
          { value: text.value, message },
        ]),
      )
      if (unmatched.length) {
        errorMessage.value = unmatched.map(getViolationText).join(' ')
      } else if (!messages.size) {
        errorMessage.value =
          response?.errors?.filter(Boolean).join(' ') ||
          $t('unexpectedMutationError', 'An unexpected error happened.')
      }
      return
    }
    emit('close')
  } catch (e: any) {
    errorMessage.value =
      e?.message ||
      $t('translationsApplyError', 'Failed to apply translations.')
  } finally {
    isApplying.value = false
  }
}

onMounted(() => {
  loadTexts()
})
</script>
