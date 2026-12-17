<template>
  <PluginItemAction
    v-if="isTranslating && canAutoTranslate"
    id="auto-translate"
    multiple
    :title="autoTranslateLabel"
    :description="
      $t(
        'translationsAutoTranslateDescription',
        'Automatically translate the texts of this block.',
      )
    "
    icon="bk_mdi_translate"
    :weight="-80"
    @click="onClick"
  >
    <template #icon>
      <Icon
        name="bk_mdi_translate"
        class="size-25 pointer-events-none text-orange-normal"
      />
      <div
        class="text-[9px] font-bold absolute left-1/2 -translate-x-1/2 bottom-[-4px] text-orange-dark bg-orange-normal rounded-full px-3 leading-[11px] border-2 border-mono-900 group-hover/button:border-mono-700"
      >
        AUTO
      </div>
    </template>
  </PluginItemAction>

  <DiffApproval
    v-if="phase === 'approving'"
    :key="approvalRun"
    :items="approvalItems"
    insertions-only
    editable
    @apply="onApply"
    @cancel="onCancel"
  />
</template>

<script lang="ts" setup>
import { ref, computed, useBlokkli } from '#imports'
import { PluginItemAction } from '#blokkli/editor/plugins'
import { DiffApproval, Icon } from '#blokkli/editor/components'
import { emitMessage } from '#blokkli/editor/events'
import type {
  ApprovalItem,
  DiffApplyPayload,
} from '#blokkli/editor/components/DiffApproval/types'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import { needsAutoTranslation } from '#blokkli/editor/helpers/translations'

const {
  adapter,
  $t,
  state,
  context,
  selection,
  types,
  ui,
  permissions,
  blocks,
  fieldValue,
} = useBlokkli()

const phase = ref<'idle' | 'loading' | 'approving'>('idle')
const approvalItems = ref<ApprovalItem[]>([])
// Counts the approvals of one request: a rejected one starts again.
const approvalRun = ref(0)

const isTranslating = computed(() => state.editMode.value === 'translating')

const canAutoTranslate = computed(
  () =>
    !!adapter.requestTranslation &&
    !!adapter.loadTextFieldValuesForLanguage &&
    !!adapter.importTranslationsBatched,
)

const autoTranslateLabel = computed(() =>
  $t('translationsAutoTranslate', 'Auto-translate'),
)

function resolveFieldLabel(
  entityType: string,
  bundle: string,
  uuid: string,
  fieldName: string,
): string {
  const config = types.getEditableField(
    { type: entityType, bundle, uuid },
    fieldName,
  )
  return config?.label || fieldName
}

async function onClick() {
  if (phase.value !== 'idle') {
    return
  }

  phase.value = 'loading'
  ui.setTransform(autoTranslateLabel.value)

  try {
    const sourceLanguage = state.translation.value.sourceLanguage || 'en'
    const targetLanguage = context.value.language
    const selectedUuids = new Set(selection.uuids.value)

    const [sourceValues, targetValues] = await Promise.all([
      adapter.loadTextFieldValuesForLanguage!(sourceLanguage).then((rows) =>
        fieldValue.withDefaultTexts(rows, sourceLanguage),
      ),
      adapter.loadTextFieldValuesForLanguage!(targetLanguage).then((rows) =>
        fieldValue.withDefaultTexts(rows, targetLanguage),
      ),
    ])
    const targetByKey = new Map(
      targetValues.map((v) => [`${v.uuid}:${v.fieldName}`, v]),
    )
    const candidates = sourceValues.filter(
      (v) =>
        selectedUuids.has(v.uuid) &&
        permissions.canEditFieldValue(
          { type: v.entityType, bundle: v.entityBundle, uuid: v.uuid },
          v.fieldName,
        ),
    )
    if (!candidates.length) {
      return
    }

    const toTranslate = candidates.filter((v) =>
      needsAutoTranslation(
        v,
        targetByKey.get(`${v.uuid}:${v.fieldName}`),
        targetLanguage,
        !!blocks
          .getBlock(v.uuid)
          ?.outdatedTranslations.includes(targetLanguage),
      ),
    )
    if (!toTranslate.length) {
      emitMessage(
        $t(
          'translationsAutoTranslateNothing',
          'Every text of the selection is translated and up to date.',
        ),
        'warning',
      )
      return
    }

    const byKey = new Map<string, TextFieldValue>(
      toTranslate.map((v) => [`${v.uuid}:${v.fieldName}`, v]),
    )

    const response = await adapter.requestTranslation!(
      toTranslate.map((v) => ({
        key: `${v.uuid}:${v.fieldName}`,
        text: v.value,
        isHtml: v.fieldType === 'markup',
        sourceLanguage,
        targetLanguage,
      })),
    )

    if (!response.success) {
      emitMessage(
        response.errors?.join(', ') ||
          $t('translationsRequestFailed', 'Translation request failed.'),
        'error',
      )
      return
    }
    if (!response.data.length) {
      return
    }

    let id = 0
    approvalItems.value = response.data.map((result) => {
      const separatorIndex = result.key.indexOf(':')
      const uuid = result.key.substring(0, separatorIndex)
      const fieldName = result.key.substring(separatorIndex + 1)
      const source = byKey.get(result.key)
      return {
        id: id++,
        uuid,
        fieldName,
        fieldLabel: source
          ? resolveFieldLabel(
              source.entityType,
              source.entityBundle,
              uuid,
              fieldName,
            )
          : fieldName,
        value: result.translatedText,
      }
    })

    phase.value = 'approving'
  } finally {
    ui.setTransform(null)
    if (phase.value === 'loading') {
      phase.value = 'idle'
    }
  }
}

async function onApply(data: DiffApplyPayload) {
  const targetLanguage = context.value.language
  const accepted = approvalItems.value
    // Anything not explicitly rejected counts as accepted, matching the agent
    // tools — a key can be absent, e.g. after a manual edit collapsed an item.
    .filter((item) => data.selected[String(item.id)] !== false)
    .map((item) => ({
      ...item,
      value: data.edited[String(item.id)] ?? item.value,
    }))

  if (accepted.length) {
    const applied = await state.mutateWithLoadingState(() =>
      adapter.importTranslationsBatched!({
        items: accepted.map((item) => ({
          langcode: targetLanguage,
          uuid: item.uuid,
          fieldName: item.fieldName,
          fieldValue: item.value,
        })),
      }),
    )
    if (!applied) {
      // Rejected: DiffApproval has reset its previews for the apply, so it
      // starts again, with the accepted texts as the user left them. The one
      // that is wrong can be corrected there.
      approvalItems.value = accepted
      approvalRun.value++
      return
    }
  }

  finishApproval()
}

function onCancel() {
  finishApproval()
}

function finishApproval() {
  // Setting the phase to idle unmounts DiffApproval, which restores its own
  // preview overlays on unmount.
  phase.value = 'idle'
  approvalItems.value = []
}

defineOptions({
  name: 'AutoTranslate',
})
</script>
