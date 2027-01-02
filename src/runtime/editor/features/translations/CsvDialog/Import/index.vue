<template>
  <FileDropHandler
    icon="bk_mdi_translate"
    :label="$t('translationsDropToImport', 'Drop CSV or PO file to import')"
    :accept="acceptTranslationFile"
    @drop="addFiles"
  >
    <PanelSection :title="$t('translationsCsvImportFileTitle', 'File')" padded>
      <div v-if="files.length" class="flex flex-wrap items-center gap-8">
        <div
          v-for="(file, index) in files"
          :key="index"
          class="flex items-center gap-5 bg-mono-100 rounded-full pl-10 pr-5 py-3 text-sm text-mono-800"
        >
          <span>{{ file.name }}</span>
          <button
            class="rounded-full p-2 text-mono-400 hover:text-mono-900 hover:bg-mono-200"
            @click="removeFile(file)"
          >
            <Icon name="bk_mdi_close" class="size-15" />
          </button>
        </div>
        <button
          class="bk-button bk-scheme-mono bk-is-small"
          @click.prevent="triggerFileDialog"
        >
          {{ $t('addFiles', 'Add files', { more: true }) }}
        </button>
      </div>
      <button
        v-else
        type="button"
        class="bk-button bk-scheme-mono"
        @click.prevent="triggerFileDialog"
      >
        {{ $t('translationsSelectImportFile', 'Select CSV or PO file') }}
      </button>
    </PanelSection>

    <template v-if="files.length">
      <div
        v-if="changes && !changes.length"
        data-test="translations-csv-import-no-changes"
        class="py-20 text-center text-mono-500"
      >
        {{ $t('translationsCsvNoChanges', 'No changes found') }}
      </div>
      <PanelSection
        v-else-if="changes && changes.length"
        data-test="translations-csv-import-changes"
        :title="
          (changes.length === 1
            ? $t(
                'translationsCsvChangesTitleOne',
                '@count/@total field will be updated',
              )
            : $t(
                'translationsCsvChangesTitle',
                '@count/@total fields will be updated',
              )
          )
            .replace('@count', selectedCount.toString())
            .replace('@total', changes.length.toString())
        "
      >
        <SelectionTable
          show-selection
          :selected-count="selectedCount"
          :total-count="changes.length"
          @toggle-all="toggleAll"
        >
          <template #header>
            <th>{{ sourceLangName }}</th>
            <th v-if="!isMultiLang">
              {{ $t('changes', 'Changes') }}
            </th>
            <th v-for="lang in languages" v-else :key="lang">
              {{ langName(lang) }}
            </th>
          </template>
          <template #body>
            <tr
              v-for="row in rows"
              :key="row.key"
              data-test="translations-csv-import-row"
              :data-test-key="row.key"
            >
              <td>
                <div class="bk-checkbox">
                  <input
                    type="checkbox"
                    data-test="translations-csv-import-row-checkbox"
                    :checked="isRowSelected(row)"
                    @change="toggleRow(row)"
                  />
                  <span class="mt-0! before:mt-0!" />
                </div>
              </td>
              <td>
                {{ row.source }}
              </td>
              <template v-if="!isMultiLang">
                <td>
                  <DiffValue
                    :before="singleLangChange(row).current"
                    :after="singleLangChange(row).imported"
                    :plain="singleLangChange(row).plain"
                    :after-only="
                      !singleLangChange(row).current ||
                      singleLangChange(row).current === row.source
                    "
                  />
                  <RowError
                    v-if="refused.has(singleLangChange(row).id)"
                    :message="refused.get(singleLangChange(row).id)!"
                    :reveal="row.key === firstRefusedKey"
                  />
                </td>
              </template>
              <template v-else>
                <td
                  v-for="lang in languages"
                  :key="lang"
                  data-test="translations-csv-import-cell"
                  :data-test-langcode="lang"
                >
                  <div v-if="row.changes[lang]" class="flex items-start gap-8">
                    <div class="bk-checkbox shrink-0">
                      <input
                        v-model="selected[row.changes[lang]!.id]"
                        type="checkbox"
                      />
                      <span class="mt-0! before:mt-0!" />
                    </div>
                    <DiffValue
                      :before="row.changes[lang]!.current"
                      :after="row.changes[lang]!.imported"
                      :plain="row.changes[lang]!.plain"
                      :after-only="
                        !row.changes[lang]!.current ||
                        row.changes[lang]!.current === row.source
                      "
                    />
                  </div>
                  <span v-else class="bk-is-empty">&mdash;</span>
                  <RowError
                    v-if="
                      row.changes[lang] && refused.has(row.changes[lang]!.id)
                    "
                    :message="refused.get(row.changes[lang]!.id)!"
                    :reveal="row.key === firstRefusedKey"
                  />
                </td>
              </template>
            </tr>
          </template>
        </SelectionTable>

        <div class="mt-15">
          <FormToggle
            v-model="markUpToDate"
            class="h-auto!"
            :label="$t('translationsMarkUpToDate', 'Mark as up-to-date')"
          />
        </div>

        <template #actions>
          <PanelAction
            data-test="translations-csv-import-apply"
            :data-test-count="selectedCount"
            icon="bk_mdi_check"
            :disabled="!selectedCount"
            :title="
              selectedCount === 1
                ? $t('translationsCsvApplyOne', 'Import 1 translation')
                : $t(
                    'translationsCsvApply',
                    'Import @count translations',
                  ).replace('@count', selectedCount.toString())
            "
            @click="applyImport"
          />
        </template>
      </PanelSection>
    </template>
    <input
      ref="fileInputEl"
      data-test="translations-csv-import-file"
      type="file"
      accept=".csv,.po,text/csv"
      multiple
      class="hidden"
      @change="onFileSelected"
    />
  </FileDropHandler>
</template>

<script lang="ts" setup>
import { ref, computed, useBlokkli, useTemplateRef, onMounted } from '#imports'
import {
  DiffValue,
  FileDropHandler,
  FormToggle,
  Icon,
} from '#blokkli/editor/components'
import { emitMessage } from '#blokkli/editor/events'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import { parseCsv, type CsvRow } from '../csv'
import { parsePo } from '../po'
import { itemEntityType } from '#blokkli-build/config'
import PanelSection from '#blokkli/editor/components/Panel/Section/index.vue'
import PanelAction from '#blokkli/editor/components/Panel/Action/index.vue'
import SelectionTable from '../../SelectionTable/index.vue'
import RowError from '../../RowError/index.vue'
import { getViolationText, matchViolationsToTexts } from '../../violations'

type ImportChange = {
  id: string
  key: string
  langcode: string
  source: string
  current: string
  imported: string
  /** The field is plain text: the file's value is shown as text. */
  plain: boolean
}

const props = defineProps<{
  initialFiles?: File[] | null
}>()

const emit = defineEmits<{
  close: []
}>()

const { adapter, $t, state, context, blocks, permissions, fieldValue } =
  useBlokkli()

const files = ref<File[]>([])
const changes = ref<ImportChange[] | null>(null)
const languages = ref<string[]>([])
const isMultiLang = computed(() => languages.value.length > 1)
const selected = ref<Record<string, boolean>>({})
const fileInputEl = useTemplateRef('fileInputEl')
const markUpToDate = ref(false)
/** What the backend said about the texts that it refused, per change. */
const refused = ref<Map<string, string>>(new Map())

type ImportRow = {
  key: string
  source: string
  changes: Record<string, ImportChange>
}

const rows = computed<ImportRow[]>(() => {
  if (!changes.value) return []
  const map = new Map<string, ImportRow>()
  for (const change of changes.value) {
    let row = map.get(change.key)
    if (!row) {
      row = { key: change.key, source: change.source, changes: {} }
      map.set(change.key, row)
    }
    row.changes[change.langcode] = change
  }
  return [...map.values()]
})

/** The first refused row: it is brought into view. */
const firstRefusedKey = computed(
  () =>
    rows.value.find((row) =>
      Object.values(row.changes).some((change) => refused.value.has(change.id)),
    )?.key,
)

const sourceLangName = computed(() => {
  const id = state.translation.value.sourceLanguage
  return (
    state.translation.value.availableLanguages?.find((l) => l.id === id)
      ?.name ?? id
  )
})

function langName(langcode: string): string {
  return (
    state.translation.value.availableLanguages?.find((l) => l.id === langcode)
      ?.name ?? langcode
  )
}

const selectedCount = computed(
  () => changes.value?.filter((c) => selected.value[c.id]).length ?? 0,
)

function isRowSelected(row: ImportRow): boolean {
  const rowChanges = Object.values(row.changes)
  return rowChanges.length > 0 && rowChanges.every((c) => selected.value[c.id])
}

function toggleRow(row: ImportRow) {
  const newValue = !isRowSelected(row)
  for (const change of Object.values(row.changes)) {
    selected.value[change.id] = newValue
  }
}

function singleLangChange(row: ImportRow): ImportChange {
  return Object.values(row.changes)[0]!
}

function toggleAll() {
  if (!changes.value) return
  const allSelected =
    changes.value.length > 0 && selectedCount.value === changes.value.length
  const newValue = !allSelected
  for (const change of changes.value) {
    selected.value[change.id] = newValue
  }
}

async function loadCurrentValues(
  langcode: string,
): Promise<Map<string, TextFieldValue>> {
  const map = new Map<string, TextFieldValue>()
  const values = fieldValue.withDefaultTexts(
    await adapter.loadTextFieldValuesForLanguage!(langcode),
    langcode,
  )
  for (const v of values) {
    map.set(`${v.uuid}:${v.fieldName}`, v)
  }
  return map
}

/**
 * Whether the field of a row may be changed: its block, or the page, and the
 * field itself. A row of a block that isn't there is left to the backend.
 */
function canImport(key: string): boolean {
  const separator = key.indexOf(':')
  const uuid = key.substring(0, separator)
  const fieldName = key.substring(separator + 1)
  if (uuid === context.value.entityUuid) {
    return permissions.canEditFieldValue(
      {
        type: context.value.entityType,
        bundle: context.value.entityBundle,
        uuid,
      },
      fieldName,
    )
  }
  const block = blocks.getBlock(uuid)
  return (
    !block ||
    permissions.canEditFieldValue(
      { type: itemEntityType, bundle: block.bundle, uuid },
      fieldName,
    )
  )
}

async function addFiles(newFiles: File[]) {
  const filtered = newFiles.filter(
    (f) => f.name.endsWith('.csv') || f.name.endsWith('.po'),
  )
  if (!filtered.length) return
  files.value = [...files.value, ...filtered]
  await reprocess()
}

async function removeFile(file: File) {
  files.value = files.value.filter((f) => f !== file)
  selected.value = {}
  if (!files.value.length) {
    changes.value = null
    languages.value = []
    refused.value = new Map()
    return
  }
  await reprocess()
}

async function reprocess() {
  selected.value = {}
  refused.value = new Map()
  await processFiles(files.value)
}

async function processFiles(allFiles: File[]) {
  const poFiles = allFiles.filter((f) => f.name.endsWith('.po'))
  const csvFiles = allFiles.filter((f) => f.name.endsWith('.csv'))

  if (csvFiles.length) {
    await processCsvFile(csvFiles[0]!)
  } else if (poFiles.length) {
    await processPoFiles(poFiles)
  }
}

async function processPoFiles(files: File[]) {
  // Parse all PO files and group rows by language.
  // Later files overwrite earlier ones for the same language + key.
  const rowsByLang = new Map<string, Map<string, CsvRow>>()
  const langs: string[] = []

  for (const file of files) {
    const text = await file.text()
    const parsed = parsePo(text)
    const lang = parsed.language || context.value.language

    if (!rowsByLang.has(lang)) {
      langs.push(lang)
      rowsByLang.set(lang, new Map())
    }
    const langRows = rowsByLang.get(lang)!
    for (const row of parsed.rows) {
      langRows.set(row.key, row)
    }
  }

  // Load current values and build changes.
  const newChanges: ImportChange[] = []
  for (const lang of langs) {
    const currentMap = await loadCurrentValues(lang)
    for (const row of rowsByLang.get(lang)!.values()) {
      const current = currentMap.get(row.key)
      const currentValue = current?.value ?? ''
      if (
        row.translation !== currentValue &&
        row.translation !== '' &&
        canImport(row.key)
      ) {
        const change: ImportChange = {
          id: `${lang}:${row.key}`,
          key: row.key,
          langcode: lang,
          source: row.source,
          current: currentValue,
          imported: row.translation,
          plain: current?.fieldType === 'plain',
        }
        newChanges.push(change)
        selected.value[change.id] = true
      }
    }
  }

  languages.value = langs
  changes.value = newChanges
}

async function processCsvFile(file: File) {
  const text = await file.text()
  const parsed = parseCsv(text)

  if (parsed.type === 'single') {
    // Single-language CSV → current translation language.
    const lang = context.value.language
    const currentMap = await loadCurrentValues(lang)

    const newChanges: ImportChange[] = []
    for (const row of parsed.rows) {
      const current = currentMap.get(row.key)
      const currentValue = current?.value ?? ''
      if (
        row.translation !== currentValue &&
        row.translation !== '' &&
        canImport(row.key)
      ) {
        const change: ImportChange = {
          id: `${lang}:${row.key}`,
          key: row.key,
          langcode: lang,
          source: row.source,
          current: currentValue,
          imported: row.translation,
          plain: current?.fieldType === 'plain',
        }
        newChanges.push(change)
        selected.value[change.id] = true
      }
    }

    languages.value = [lang]
    changes.value = newChanges
  } else {
    // Multi-language CSV → one change per language per field.
    const currentMaps = new Map<string, Map<string, TextFieldValue>>()
    for (const lang of parsed.languages) {
      currentMaps.set(lang, await loadCurrentValues(lang))
    }

    const newChanges: ImportChange[] = []
    for (const row of parsed.rows) {
      for (const lang of parsed.languages) {
        const translation = row.translations[lang] ?? ''
        const current = currentMaps.get(lang)?.get(row.key)
        const currentValue = current?.value ?? ''
        if (
          translation !== currentValue &&
          translation !== '' &&
          canImport(row.key)
        ) {
          const change: ImportChange = {
            id: `${lang}:${row.key}`,
            key: row.key,
            langcode: lang,
            source: row.source,
            current: currentValue,
            imported: translation,
            plain: current?.fieldType === 'plain',
          }
          newChanges.push(change)
          selected.value[change.id] = true
        }
      }
    }

    languages.value = parsed.languages
    changes.value = newChanges
  }
}

async function onFileSelected(e: Event) {
  const fileList = (e.target as HTMLInputElement).files
  if (!fileList?.length) return
  await addFiles([...fileList])
  // Reset so re-selecting the same file triggers change.
  if (fileInputEl.value) {
    fileInputEl.value.value = ''
  }
}

async function applyImport() {
  if (!changes.value) return

  const selectedChanges = changes.value.filter((c) => selected.value[c.id])
  if (!selectedChanges.length) return

  const items = selectedChanges.map((change) => {
    const separatorIndex = change.key.indexOf(':')
    return {
      langcode: change.langcode,
      uuid: change.key.substring(0, separatorIndex),
      fieldName: change.key.substring(separatorIndex + 1),
      fieldValue: change.imported,
    }
  })

  refused.value = new Map()

  let response
  try {
    response = await state.applyMutationSilently(() =>
      adapter.importTranslationsBatched!({
        items,
        markUpToDate: markUpToDate.value,
      }),
    )
  } catch (e) {
    emitMessage(
      $t('unexpectedMutationError', 'An unexpected error happened.'),
      'error',
      e,
    )
    return
  }

  if (response?.success) {
    emit('close')
    return
  }

  // Rejected: the dialog stays open with its selection. What the backend said
  // goes to the row of the text it is about, and into a message if it is about
  // none.
  const { messages, unmatched } = matchViolationsToTexts(
    response?.violations ?? [],
    selectedChanges,
  )
  refused.value = new Map(
    [...messages].map(([change, message]) => [change.id, message]),
  )

  const reasons = unmatched.length
    ? unmatched.map(getViolationText)
    : messages.size
      ? []
      : (response?.errors?.filter(Boolean) ?? [])
  if (reasons.length) {
    emitMessage(reasons.join('\n'), 'error')
  } else if (!messages.size) {
    emitMessage(
      $t('unexpectedMutationError', 'An unexpected error happened.'),
      'error',
    )
  }
}

function acceptTranslationFile(item: DataTransferItem): boolean {
  if (item.kind !== 'file') return false
  if (item.type.startsWith('text/') || !item.type) return true
  return false
}

function triggerFileDialog() {
  fileInputEl.value?.click()
}

onMounted(() => {
  if (props.initialFiles?.length) {
    addFiles(props.initialFiles)
  } else {
    triggerFileDialog()
  }
})
</script>
