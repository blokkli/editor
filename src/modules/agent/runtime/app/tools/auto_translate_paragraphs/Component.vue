<template>
  <DiffApproval
    v-if="phase === 'approving' && approvalItems.length > 0"
    :items="approvalItems"
    insertions-only
    show-reason
    editable
    @apply="onApply"
    @cancel="onCancel"
  />
</template>

<script lang="ts" setup>
import { useBlokkli, ref, onMounted } from '#imports'
import { DiffApproval } from '#blokkli/editor/components'
import { splitIntoSegments } from '#blokkli/editor/helpers/diff'
import type {
  McpToolContext,
  ComponentToolResult,
  ToolError,
} from '#blokkli/agent/app/types'
import type {
  ApprovalItem,
  DiffApplyPayload,
} from '#blokkli/editor/components/DiffApproval/types'
import type { TextFieldValue } from '#blokkli/editor/providers/fieldValue'
import { needsAutoTranslation } from '#blokkli/editor/helpers/translations'
import {
  skippedFieldsMessage,
  appendAgentNote,
  rejectedWithoutReasonMessage,
  partialRejectionGuidance,
  manualEditsMessage,
  decideFieldUpdates,
  fieldUpdateFailure,
  type RejectedByUser,
} from '../fieldDiffApproval'
import {
  outdatedAmong,
  stillOutdatedMessage,
} from '../../helpers/outdatedTranslations'
import type { ComponentParams, AutoTranslateResult } from './index'
import type { FieldDiffDetailItem } from '../../components/FieldDiffDetails/index.vue'

const props = defineProps<{
  context: McpToolContext
  params: ComponentParams
}>()

const emit = defineEmits<{
  (
    e: 'done',
    result: ComponentToolResult<AutoTranslateResult> | ToolError,
  ): void
}>()

const blokkli = useBlokkli()
const { $t, state, context: entityContext, types, fieldValue } = blokkli

const phase = ref<'loading' | 'approving'>('loading')
const approvalItems = ref<ApprovalItem[]>([])
/** The `uuid:fieldName` keys of the plain fields, for the details. */
const plainKeys = new Set<string>()

// `requestTranslation`, `loadTextFieldValuesForLanguage`, and
// `importTranslationsBatched` are guaranteed by `requiredAdapterMethods` on the
// tool definition. The Component prop typing doesn't carry that narrowing, so
// every call uses `!`.
const adapter = props.context.adapter

const skippedNote = skippedFieldsMessage(props.params.skipped)

/**
 * What the model is told when the service translated nothing: the service's
 * own reason, since the same call fails the same way without one.
 */
function serviceFailure(errors: string[] | undefined): string {
  const reason = errors?.length
    ? `The site's translation service failed: ${errors.join(' ')}`
    : "The site's translation service returned no translation."
  return `${reason} Don't call it again for these texts. Tell the user, or translate them with delegate_text_rewrite and the template \`translate\`, which translates from the source language too.`
}

function emitDone(result: ComponentToolResult<AutoTranslateResult>): void {
  emit('done', {
    ...result,
    agentMessage: appendAgentNote(result.agentMessage, skippedNote),
  })
}

/** The backend rejected the values: the tool ends with an error. */
function emitFailure(failure: string): void {
  emit('done', { error: appendAgentNote(failure, skippedNote) ?? failure })
}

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

onMounted(async () => {
  const sourceLanguage = state.translation.value.sourceLanguage || ''
  const targetLanguage = entityContext.value.language

  if (!sourceLanguage) {
    emitDone({
      acceptedCount: 0,
      rejectedByUser: {},
      label: $t('aiAgentAutoTranslateNoSource', 'No source language available'),
      agentMessage:
        'The host entity has no source language configured, so there is nothing to auto-translate from.',
    })
    return
  }

  const requestedUuids = new Set(props.params.uuids)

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
      requestedUuids.has(v.uuid) &&
      v.value.trim().length > 0 &&
      blokkli.permissions.canEditFieldValue(
        { type: v.entityType, bundle: v.entityBundle, uuid: v.uuid },
        v.fieldName,
      ),
  )

  if (!candidates.length) {
    emitDone({
      acceptedCount: 0,
      rejectedByUser: {},
      label: $t('aiAgentAutoTranslateNoFields', 'No text fields to translate'),
      agentMessage:
        'No text fields were found on the requested paragraphs in the source language. Use get_page_structure or get_content_fields to inspect what is editable.',
    })
    return
  }

  const toTranslate = candidates.filter((v) =>
    needsAutoTranslation(
      v,
      targetByKey.get(`${v.uuid}:${v.fieldName}`),
      targetLanguage,
      !!blokkli.blocks
        .getBlock(v.uuid)
        ?.outdatedTranslations.includes(targetLanguage),
    ),
  )

  if (!toTranslate.length) {
    emitDone({
      acceptedCount: 0,
      rejectedByUser: {},
      label: $t(
        'aiAgentAutoTranslateUpToDate',
        'Every text is translated and up to date',
      ),
      agentMessage:
        'Every text of these paragraphs is translated and up to date, and the service only translates what is missing or outdated. To translate a text anew, use delegate_text_rewrite with the template `translate`: it translates from the source language, and changes a translation only where it is wrong.',
    })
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

  if (!response.success || !response.data.length) {
    emitDone({
      acceptedCount: 0,
      rejectedByUser: {},
      label: $t('aiAgentAutoTranslateFailed', 'Translation request failed'),
      agentMessage: serviceFailure(response.errors),
    })
    return
  }

  let id = 0
  approvalItems.value = response.data.map((result) => {
    const separatorIndex = result.key.indexOf(':')
    const uuid = result.key.substring(0, separatorIndex)
    const fieldName = result.key.substring(separatorIndex + 1)
    const source = byKey.get(result.key)
    if (source?.fieldType === 'plain') {
      plainKeys.add(result.key)
    }
    // Use the source-language value as `before` so rejecting a translated
    // chunk restores the source-language chunk at the same position (the
    // user explicitly chose this behaviour over all-or-nothing).
    const segments = source
      ? (splitIntoSegments(
          source.value,
          result.translatedText,
          source.fieldType,
        ) ?? undefined)
      : undefined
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
      segments,
    }
  })

  phase.value = 'approving'
})

async function onApply(data: DiffApplyPayload) {
  const targetLanguage = entityContext.value.language
  const items = approvalItems.value

  const { updates, rejectedByUser, acceptedCount, totalCount, editedFields } =
    decideFieldUpdates(
      items,
      data.selected,
      data.reasons,
      data.edited,
      data.atomicItemIds,
    )

  if (updates.length) {
    // Without the editor's own error message: the conversation shows that the
    // tool failed, and the agent gets what the backend said.
    const response = await props.context.applyMutation(() =>
      adapter.importTranslationsBatched!({
        items: updates.map((u) => ({
          langcode: targetLanguage,
          uuid: u.uuid,
          fieldName: u.fieldName,
          fieldValue: u.fieldValue,
        })),
      }),
    )
    if (!response?.success) {
      emitFailure(fieldUpdateFailure(response))
      return
    }
  }

  const label =
    acceptedCount === totalCount
      ? totalCount === 1
        ? $t('aiAgentAutoTranslateAllAppliedOne', 'Translation applied')
        : $t(
            'aiAgentAutoTranslateAllApplied',
            'All @count translations applied',
          ).replace('@count', String(acceptedCount))
      : $t(
          'aiAgentAutoTranslateSomeApplied',
          '@applied of @total translations applied',
        )
          .replace('@applied', String(acceptedCount))
          .replace('@total', String(totalCount))

  // The "before" stays empty: source-language and target-language live in
  // different translations, so a direct side-by-side isn't meaningful in the
  // details panel.
  const updatesByItem = new Map<string, string>(
    updates.map((u) => [`${u.uuid}:${u.fieldName}`, u.fieldValue]),
  )
  const _details: FieldDiffDetailItem[] = items
    .filter((item) => updatesByItem.has(`${item.uuid}:${item.fieldName}`))
    .map((item) => ({
      fieldLabel: item.fieldLabel,
      before: '',
      after: updatesByItem.get(`${item.uuid}:${item.fieldName}`)!,
      plain: plainKeys.has(`${item.uuid}:${item.fieldName}`),
    }))

  const editedByUser: Record<string, Record<string, { value: string }>> = {}
  for (const e of editedFields) {
    const fields = editedByUser[e.uuid] ?? {}
    fields[e.fieldName] = { value: e.value }
    editedByUser[e.uuid] = fields
  }

  emitDone({
    acceptedCount,
    rejectedByUser,
    editedByUser: editedFields.length > 0 ? editedByUser : undefined,
    label,
    agentMessage: appendAgentNote(
      appendAgentNote(
        appendAgentNote(
          partialRejectionGuidance(rejectedByUser),
          rejectedWithoutReasonMessage(rejectedByUser),
        ),
        manualEditsMessage(editedFields),
      ),
      // The service's texts are saved like any other: the editor's mark of
      // an outdated translation stays, and is the user's to clear. Not while
      // they rejected a text: the translation isn't settled yet.
      Object.keys(rejectedByUser).length
        ? undefined
        : stillOutdatedMessage(
            outdatedAmong(
              blokkli.blocks.getBlock,
              props.params.uuids,
              targetLanguage,
            ),
            !!adapter.markTranslationUpToDate,
          ),
    ),
    historyIndex: state.currentMutationIndex.value,
    _details,
  })
}

function onCancel() {
  const rejectedByUser: RejectedByUser = {}
  for (const item of approvalItems.value) {
    const fields = rejectedByUser[item.uuid] ?? {}
    fields[item.fieldName] = { reasonForRejection: '' }
    rejectedByUser[item.uuid] = fields
  }

  emitDone({
    acceptedCount: 0,
    rejectedByUser,
    label: $t('aiAgentAutoTranslateAllRejected', 'All translations rejected'),
    agentMessage:
      'All translations were rejected by the user. Ask what they would like instead before retrying.',
  })
}
</script>
