<template>
  <DiffApproval
    v-if="items.length > 0 && params.requireApproval !== false"
    :items="items"
    show-reason
    editable
    @apply="applySelected"
    @cancel="rejectAll"
  />
</template>

<script lang="ts" setup>
import { useBlokkli, ref, onMounted } from '#imports'
import { DiffApproval } from '#blokkli/editor/components'
import {
  segmentsHaveChanges,
  splitIntoSegments,
} from '#blokkli/editor/helpers/diff'
import type {
  McpToolContext,
  ComponentToolResult,
  ToolError,
} from '#blokkli/agent/app/types'
import type { ComponentParams, BatchRewriteResult } from './index'
import {
  readAgentFieldValue,
  resolveHost as resolveBlockHost,
} from '../helpers'
import {
  applyCallOperations,
  missedOperationsMessage,
  type MissedOperation,
} from './operations'
import {
  applyFieldDiffs,
  rejectedWithoutReasonMessage,
  partialRejectionGuidance,
  manualEditsMessage,
  skippedFieldsMessage,
  appendAgentNote,
  type RejectedByUser,
} from '../fieldDiffApproval'
import type {
  ApprovalItem,
  DiffApplyPayload,
} from '#blokkli/editor/components/DiffApproval/types'
import type { FieldDiffDetailItem } from '../../components/FieldDiffDetails/index.vue'

const props = defineProps<{
  context: McpToolContext
  params: ComponentParams
}>()

const emit = defineEmits<{
  (e: 'done', result: ComponentToolResult<BatchRewriteResult> | ToolError): void
}>()

const blokkli = useBlokkli()
const { $t, state, types } = blokkli

const isApplying = ref(false)

// References that `execute` dropped because the paragraph/field doesn't exist.
// Appended to every terminal agentMessage so the agent learns what was skipped.
const skippedNote = skippedFieldsMessage(props.params.skipped)

// The operations whose search found nothing: named in every result, since a
// field that they left as it was looks like one that needed no change.
const missed: MissedOperation[] = []

function emitDone(result: ComponentToolResult<BatchRewriteResult>): void {
  emit('done', {
    ...result,
    agentMessage: appendAgentNote(
      appendAgentNote(
        result.agentMessage,
        missedOperationsMessage(missed, items.length > 0),
      ),
      skippedNote,
    ),
  })
}

/** The backend rejected the values: the tool ends with an error. */
function emitFailure(failure: string): void {
  emit('done', { error: appendAgentNote(failure, skippedNote) ?? failure })
}

onMounted(() => {
  // No applicable changes (e.g. the proposed values already match the current
  // field values, so every item was filtered out). DiffApproval renders no
  // toolbar — and therefore no cancel button — for an empty item list, so emit
  // immediately to avoid a stuck state with no way out.
  if (items.length === 0) {
    // A change was meant, and none came of it: not the same as a call whose
    // values are the stored ones.
    const nothingFound = missedOperationsMessage(missed, false)
    if (nothingFound) {
      emitFailure(nothingFound)
      return
    }
    emitDone({
      acceptedCount: 0,
      rejectedByUser: {},
      label: $t('aiAgentBatchRewriteNoChanges', 'No changes detected'),
      agentMessage:
        'No changes were applied — the requested values already matched the current field values.',
    })
    return
  }

  if (props.params.requireApproval === false) {
    applySelected({
      selected: Object.fromEntries(items.map((item) => [item.id, true])),
      reasons: Object.fromEntries(items.map((item) => [item.id, ''])),
      edited: {},
      // Nothing was merged: there is no approval UI on this path, so every
      // item keeps its own per-chunk resolution.
      atomicItemIds: [],
    })
  }
})

function resolveHost(
  uuid: string,
): { entityType: string; bundle: string } | null {
  return resolveBlockHost(blokkli, uuid)
}

function resolveFieldLabel(uuid: string, fieldName: string): string {
  const host = resolveHost(uuid)
  if (!host) return fieldName
  const config = types.getEditableField(
    { type: host.entityType, bundle: host.bundle, uuid },
    fieldName,
  )
  return config?.label || fieldName
}

function getFieldType(
  uuid: string,
  fieldName: string,
): 'plain' | 'markup' | null {
  const host = resolveHost(uuid)
  if (!host) return null
  const cfg = types.getEditableField(
    { type: host.entityType, bundle: host.bundle, uuid },
    fieldName,
  )
  if (!cfg || cfg.type === 'table') return null
  // 'frame' is a markup variant — chunkable like any other rich-text field.
  return cfg.type === 'plain' ? 'plain' : 'markup'
}

/**
 * The field's current STORED value — the basis for patch operations, the diff,
 * and the reassembled value a partial acceptance writes back.
 *
 * Must not read the DOM: the rendered value carries whatever the backend's
 * filters injected, and every one of those three consumers ends up persisted.
 * Reading raw also means fields with no directive-bound element (declared purely
 * via `propsFieldMapping`) resolve, where the old DOM lookup returned null and
 * silently dropped their operations.
 */
function getCurrentValue(uuid: string, fieldName: string): string | null {
  const host = resolveHost(uuid)
  if (!host) return null
  const read = readAgentFieldValue(
    blokkli,
    host.entityType,
    uuid,
    host.bundle,
    fieldName,
  )
  return read ? read.value : null
}

let idCounter = 0
const beforeValues = new Map<number, string>()

type DraftItem = Omit<ApprovalItem, 'segments'> & {
  fieldType: 'plain' | 'markup'
}

function buildItems(): DraftItem[] {
  const result: DraftItem[] = []

  const pushItem = (
    uuid: string,
    fieldName: string,
    value: string,
    fieldType: 'plain' | 'markup',
  ) => {
    result.push({
      id: idCounter++,
      uuid,
      fieldName,
      fieldLabel: resolveFieldLabel(uuid, fieldName),
      value,
      fieldType,
    })
  }

  // Process full-value replacements from `updates`.
  if (props.params.updates) {
    for (const { uuid, fieldName, value } of props.params.updates) {
      const fieldType = getFieldType(uuid, fieldName)
      if (fieldType === null) continue
      pushItem(uuid, fieldName, value, fieldType)
    }
  }

  // Process patch operations: each field's are applied to its current value.
  if (props.params.operations?.length) {
    const applied = applyCallOperations(
      props.params.operations,
      (uuid, fieldName) =>
        getFieldType(uuid, fieldName) === null
          ? null
          : getCurrentValue(uuid, fieldName),
    )
    missed.push(...applied.missed)

    for (const { uuid, fieldName, current, value } of applied.fields) {
      const fieldType = getFieldType(uuid, fieldName)
      if (fieldType === null || value === current) continue
      pushItem(uuid, fieldName, value, fieldType)
    }
  }

  return result
}

const items: ApprovalItem[] = []
for (const draft of buildItems()) {
  const current = getCurrentValue(draft.uuid, draft.fieldName)
  if (current !== null) {
    beforeValues.set(draft.id, current)
    if (current === draft.value) continue
  }
  // Segmentation parses both values into blocks, which drops the whitespace
  // between them — so two values that differ only there come back with no
  // changed chunk at all. Such an item would produce no toggle for the user
  // while still previewing a change, so fall back to a whole-field item.
  const parsed =
    current !== null
      ? (splitIntoSegments(current, draft.value, draft.fieldType) ?? undefined)
      : undefined
  const segments = parsed && segmentsHaveChanges(parsed) ? parsed : undefined
  items.push({
    id: draft.id,
    uuid: draft.uuid,
    fieldName: draft.fieldName,
    fieldLabel: draft.fieldLabel,
    value: draft.value,
    segments,
  })
}

async function applySelected(data: DiffApplyPayload) {
  const { selected, reasons, edited, atomicItemIds } = data

  isApplying.value = true

  const {
    acceptedCount,
    rejectedByUser,
    label,
    appliedByItemId,
    editedFields,
    failure,
  } = await applyFieldDiffs(
    props.context,
    items,
    selected,
    reasons,
    edited,
    atomicItemIds,
  )

  if (failure) {
    emitFailure(failure)
    return
  }

  // Capture before/after diffs for the details panel. For segmented items the
  // "after" is the reassembled hybrid we actually wrote, not the agent's
  // proposed value.
  const _details: FieldDiffDetailItem[] = items
    .filter((item) => appliedByItemId[item.id] !== undefined)
    .map((item) => ({
      fieldLabel: item.fieldLabel,
      before: beforeValues.get(item.id) || '',
      after: appliedByItemId[item.id]!,
      plain: getFieldType(item.uuid, item.fieldName) === 'plain',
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
        partialRejectionGuidance(rejectedByUser),
        rejectedWithoutReasonMessage(rejectedByUser),
      ),
      manualEditsMessage(editedFields),
    ),
    historyIndex: state.currentMutationIndex.value,
    _details,
  })
}

async function rejectAll() {
  const rejectedByUser: RejectedByUser = {}
  for (const item of items) {
    const fields = rejectedByUser[item.uuid] ?? {}
    fields[item.fieldName] = { reasonForRejection: '' }
    rejectedByUser[item.uuid] = fields
  }

  emitDone({
    acceptedCount: 0,
    rejectedByUser,
    label: $t('aiAgentBatchRewriteAllRejected', 'All changes rejected'),
    agentMessage:
      'All changes were rejected by the user. Ask the user what they would like to change instead.',
  })
}
</script>
