<template>
  <ToolCard
    v-if="phase === 'streaming'"
    icon="bk_mdi_stream"
    :title="streamingTitle"
    @cancel="onCancel"
  >
    <div class="flex flex-col gap-3 p-10">
      <div
        v-for="field in fieldStates"
        :key="field.uuid + field.fieldName"
        class="flex items-center gap-5 text-sm text-mono-600"
        :class="{
          'text-accent-700 font-medium': field.status === 'streaming',
          'text-lime-dark': field.status === 'done',
          'text-yellow-dark': isWithoutText(field.status),
        }"
      >
        <Icon
          v-if="field.status === 'done'"
          name="bk_mdi_check"
          class="size-15"
        />
        <Icon
          v-else-if="field.status === 'cut_off'"
          name="bk_mdi_content_cut"
          class="size-15"
        />
        <Icon
          v-else-if="isWithoutText(field.status)"
          name="bk_mdi_error"
          class="size-15"
        />
        <Icon
          v-else-if="field.status === 'streaming'"
          name="bk_mdi_edit"
          class="size-15"
        />
        <Icon v-else name="bk_mdi_hourglass_empty" class="size-15" />
        <span>{{ field.fieldLabel }}</span>
      </div>
    </div>
  </ToolCard>

  <DiffApproval
    v-else-if="phase === 'approval' && completedItems.length > 0"
    :items="completedItems"
    show-reason
    editable
    @apply="applySelected"
    @cancel="rejectAllFromApproval"
  >
    <!-- The approval offers fewer fields than were asked for. Said in its
         panel, which covers the conversation. -->
    <template v-if="hasNotices" #notices>
      <NoticeBubble
        v-if="cutOffCount > 0"
        icon="bk_mdi_content_cut"
        :text="cutOffText"
        data-test="agent-rewrite-cut-off"
        :data-test-count="cutOffCount"
      />
      <NoticeBubble
        v-if="failedCount > 0"
        :icon="refused ? 'bk_mdi_block' : 'bk_mdi_error'"
        :text="failedText"
        :data-test="refused ? 'agent-rewrite-refused' : 'agent-rewrite-failed'"
        :data-test-count="failedCount"
      />
      <NoticeBubble
        v-if="unusedCount > 0"
        icon="bk_mdi_error"
        :text="unusedText"
        data-test="agent-rewrite-unused"
        :data-test-count="unusedCount"
      />
    </template>
  </DiffApproval>

  <ToolCard
    v-if="phase === 'error'"
    icon="bk_mdi_error"
    :title="$t('rewritingFailed', 'Rewriting failed')"
    @cancel="finishWithError"
  >
    <p>{{ errorMessage }}</p>
  </ToolCard>
</template>

<script lang="ts" setup>
import { useBlokkli, computed, ref, onMounted, onBeforeUnmount } from '#imports'
import { Icon, DiffApproval } from '#blokkli/editor/components'
import {
  segmentsHaveChanges,
  splitIntoSegments,
} from '#blokkli/editor/helpers/diff'
import ToolCard from '../../features/agent/Panel/ToolCard/index.vue'
import NoticeBubble from '../../components/Conversation/Item/NoticeBubble/index.vue'
import type {
  McpToolContext,
  ComponentToolResult,
  ToolError,
} from '#blokkli/agent/app/types'
import type { ComponentParams, StreamTextFieldsResult } from './index'
import { applyOperations } from '../helpers'
import {
  applyFieldDiffs,
  rejectedWithoutReasonMessage,
  rejectedFieldLines,
  rejectedSegmentLine,
  partialRejectionGuidance,
  skippedFieldsMessage,
  appendAgentNote,
  type RejectedByUser,
} from '../fieldDiffApproval'
import type {
  ApprovalItem,
  DiffApplyPayload,
} from '#blokkli/editor/components/DiffApproval/types'
import type { FieldDiffDetailItem } from '../../components/FieldDiffDetails/index.vue'
import { useFieldRewriteStream, type FieldState } from './useFieldRewriteStream'
import {
  outdatedAmong,
  stillOutdatedMessage,
} from '../../helpers/outdatedTranslations'
import {
  cutOffFieldsMessage,
  failedFieldsMessage,
  partlyUnmatchedMessage,
  refusedFieldsMessage,
  unchangedFieldsMessage,
  unmatchedFieldsMessage,
  unreadFieldsMessage,
} from './unfinishedNotes'

const props = defineProps<{
  context: McpToolContext
  params: ComponentParams
}>()

const emit = defineEmits<{
  (
    e: 'done',
    result: ComponentToolResult<StreamTextFieldsResult> | ToolError,
  ): void
}>()

const blokkli = useBlokkli()
const { $t, state } = blokkli

// References that `execute` dropped because the paragraph/field doesn't exist.
// Appended to every terminal agentMessage so the agent learns what was skipped.
const skippedNote = skippedFieldsMessage(props.params.skipped)

/**
 * A terminal message for the model, with what it has to know whatever the
 * outcome: the fields that have no new text since a response was cut off, a
 * request failed or the provider declined it, those that a complete response
 * had no edit for that
 * could be used, the edits that found nothing to replace, and the references
 * that were skipped.
 */
function withNotes(message: string | undefined): string | undefined {
  const notes = [
    cutOffFieldsMessage(unfinished('cut_off'), cutOffRequested()),
    refused.value
      ? refusedFieldsMessage(unfinished('failed'))
      : failedFieldsMessage(unfinished('failed'), failure()),
    unreadFieldsMessage(unfinished('unread')),
    unmatchedFieldsMessage(unfinished('unmatched')),
    partlyUnmatchedMessage(
      partlyUnmatched().map((fs) => ({
        uuid: fs.uuid,
        fieldName: fs.fieldName,
        unmatched: fs.unmatched,
        edits: fs.operations.length,
      })),
    ),
    skippedNote,
  ]
  return notes.reduce(appendAgentNote, message)
}

/** Whether a field ended without a new text, though one may have been meant. */
function isWithoutText(status: FieldState['status']): boolean {
  return (
    status === 'failed' ||
    status === 'cut_off' ||
    status === 'unmatched' ||
    status === 'unread'
  )
}

function emitDone(result: ComponentToolResult<StreamTextFieldsResult>): void {
  emit('done', {
    ...result,
    agentMessage: withNotes(result.agentMessage),
  })
}

/** Nothing was written: the tool ends with an error. */
function emitFailure(failure: string): void {
  emit('done', { error: withNotes(failure) ?? failure })
}

const completedItems = ref<ApprovalItem[]>([])
const beforeValues = new Map<number, string>()

// A translation that is made from the source language: the writer keeps a
// field's translation that is still right.
const keepsTranslations =
  props.params.template === 'translate' &&
  props.params.fields.some((field) => field.sourceValue !== undefined)

/**
 * What the model is told about the fields of the request that the approval
 * didn't offer since the writer left them as they are: it left them out of
 * a complete response, or wrote the text they had.
 */
function unchangedNote(): string | undefined {
  const offered = new Set(
    completedItems.value.map((item) => `${item.uuid}:${item.fieldName}`),
  )
  const unchanged = fieldStates.filter(
    (fs) =>
      (fs.status === 'done' || fs.status === 'pending') &&
      !offered.has(`${fs.uuid}:${fs.fieldName}`),
  )
  return unchangedFieldsMessage(unchanged.length, keepsTranslations)
}

/**
 * What the model is told after a translation from the source language about
 * the request's paragraphs that the editor still marks as outdated: a new
 * text doesn't clear the mark, and it is the user's to clear.
 */
function outdatedNote(): string | undefined {
  if (!keepsTranslations) return undefined
  return stillOutdatedMessage(
    outdatedAmong(
      blokkli.blocks.getBlock,
      props.params.fields.map((field) => field.uuid),
      blokkli.context.value.language,
    ),
    !!blokkli.adapter.markTranslationUpToDate,
  )
}

// The streaming subsystem (SSE transport, markup buffering, live-DOM overrides,
// readability retry) lives in the composable. `transitionToApproval` is the seam
// between streaming and the approval UI — it reads composable-owned state but
// writes approval state, so it stays here and is injected as `onComplete`.
const stream = useFieldRewriteStream({
  context: props.context,
  params: props.params,
  onComplete: () => transitionToApproval(),
})
const {
  phase,
  errorMessage,
  streamingTitle,
  fieldStates,
  findFieldState,
  findOverride,
  start,
  restoreAll,
  abort,
  dispose,
  unfinished,
  partlyUnmatched,
  cutOffRequested,
  failure,
  refused,
} = stream

// What the approval says when it offers fewer fields than were asked for.
const cutOffCount = computed(() => unfinished('cut_off').length)
const failedCount = computed(() => unfinished('failed').length)
// The request failed, or the provider's safeguards declined it.
const failedText = computed(() =>
  (refused.value
    ? $t(
        'aiAgentDelegateRewriteRefusedFields',
        "Fields not rewritten: @count of @total. The model's provider declined the request.",
      )
    : $t(
        'aiAgentDelegateRewriteFailedFields',
        'Fields not rewritten: @count of @total. The request failed.',
      )
  )
    .replace('@count', String(failedCount.value))
    .replace('@total', String(props.params.fields.length)),
)
const cutOffText = computed(() =>
  $t(
    'aiAgentDelegateRewriteCutOff',
    'Fields not rewritten: @count of @total. The response reached its length limit.',
  )
    .replace('@count', String(cutOffCount.value))
    .replace('@total', String(props.params.fields.length)),
)
// The response was complete, and these fields have no new text all the same:
// their edits found nothing to replace, or a part of the response was no edit.
const unusedCount = computed(
  () => unfinished('unmatched').length + unfinished('unread').length,
)
const unusedText = computed(() =>
  $t(
    'aiAgentDelegateRewriteUnusedFields',
    'Fields not rewritten: @count of @total. A part of the response could not be applied.',
  )
    .replace('@count', String(unusedCount.value))
    .replace('@total', String(props.params.fields.length)),
)

/** Whether the approval has something to say above its list. */
const hasNotices = computed<boolean>(
  () => cutOffCount.value > 0 || failedCount.value > 0 || unusedCount.value > 0,
)

function transitionToApproval() {
  let idCounter = 0
  const items: ApprovalItem[] = []

  for (const fs of fieldStates) {
    if (fs.status !== 'done') continue

    const override = findOverride(fs.uuid, fs.fieldName)
    if (!override) continue

    // Compute the final value based on mode.
    let finalValue: string
    if (fs.mode === 'patch') {
      finalValue = applyOperations(fs.baseValue, fs.operations)
    } else {
      finalValue = fs.fullValue
    }

    // Skip fields where value didn't change. Compared against the STORED value
    // — `originalValue` is the rendered one, so it would report a change for
    // every field the backend's filters decorate.
    if (override.rawOriginalValue === finalValue) continue

    const itemId = idCounter++

    // Resolve the field type so chunk segmentation only fires for markup
    // fields — plain text stays whole-field.
    const field = props.params.fields.find(
      (f) => f.uuid === fs.uuid && f.fieldName === fs.fieldName,
    )
    // Segmentation parses both values into blocks, which drops the whitespace
    // between them — so two values that differ only there come back with no
    // changed chunk at all, leaving the user a preview but nothing to toggle.
    // Fall back to a whole-field item in that case.
    const parsed = field
      ? (splitIntoSegments(
          override.rawOriginalValue,
          finalValue,
          field.fieldType,
        ) ?? undefined)
      : undefined
    const segments = parsed && segmentsHaveChanges(parsed) ? parsed : undefined

    items.push({
      id: itemId,
      uuid: fs.uuid,
      fieldName: fs.fieldName,
      fieldLabel: fs.fieldLabel,
      value: finalValue,
      segments,
    })

    beforeValues.set(itemId, override.rawOriginalValue)
  }

  if (items.length === 0) {
    restoreAll()
    const endedEarly = failedCount.value > 0 || cutOffCount.value > 0
    const unfinishedText = failedCount.value
      ? failedText.value
      : cutOffCount.value
        ? cutOffText.value
        : unusedCount.value
          ? unusedText.value
          : undefined
    // No field was written in full: the rewrite failed.
    if (unfinishedText && !fieldStates.some((fs) => fs.status === 'done')) {
      emitFailure(
        endedEarly
          ? 'The rewrite produced no complete text.'
          : 'The rewrite produced no edit that could be applied.',
      )
      return
    }
    // No changes: in no field, or in none of those that were written in full.
    // No approval says how many weren't, so the tool's row does.
    emitDone({
      acceptedCount: 0,
      rejectedByUser: {},
      label:
        unfinishedText ??
        $t('aiAgentDelegateRewriteNoChanges', 'No changes detected'),
      agentMessage: unfinishedText
        ? 'The rewriting produced no changes to the fields it completed.'
        : keepsTranslations
          ? appendAgentNote(
              'The rewriting produced no changes to any fields: the writer found that every translation still says what the text in the source language says.',
              outdatedNote(),
            )
          : 'The rewriting produced no changes to any fields.',
    })
    return
  }

  // Restore all overrides before showing approval UI.
  // The Item.vue components will apply their own overrides.
  restoreAll()

  completedItems.value = items
  phase.value = 'approval'
}

function onCancel() {
  abort()
  restoreAll()
  emitDone({
    acceptedCount: 0,
    rejectedByUser: {},
    label: $t('aiAgentDelegateRewriteCancelled', 'Rewriting cancelled'),
    agentMessage: 'Rewriting was cancelled by the user.',
  })
}

function finishWithError() {
  restoreAll()
  emitDone({
    acceptedCount: 0,
    rejectedByUser: {},
    label: $t('rewritingFailed', 'Rewriting failed'),
    agentMessage: `Rewriting failed: ${errorMessage.value}`,
  })
}

function rejectAllFromApproval() {
  const rejectedByUser: RejectedByUser = {}
  for (const item of completedItems.value) {
    const fields = rejectedByUser[item.uuid] ?? {}
    fields[item.fieldName] = { reasonForRejection: '' }
    rejectedByUser[item.uuid] = fields
  }

  emitDone({
    acceptedCount: 0,
    rejectedByUser,
    label: $t('aiAgentDelegateRewriteAllRejected', 'All changes rejected'),
    agentMessage: appendAgentNote(
      'All proposed changes were rejected by the user. Ask the user what they would like to change instead.',
      unchangedNote(),
    ),
  })
}

async function applySelected(data: DiffApplyPayload) {
  const { selected, reasons, edited } = data

  const {
    acceptedCount,
    rejectedByUser,
    label,
    appliedByItemId,
    editedFields,
    failure,
  } = await applyFieldDiffs(
    props.context,
    completedItems.value,
    selected,
    reasons,
    edited,
  )

  if (failure) {
    emitFailure(failure)
    return
  }

  // Build a detailed agentMessage so the main agent knows what the sub-agent produced.
  const parts: string[] = []

  // Fully accepted fields: written unmodified, and absent from rejectedByUser.
  // Manually revised fields get their own section below.
  const editedItemIds = new Set(editedFields.map((e) => e.itemId))
  const fullyAccepted = completedItems.value.filter(
    (item) =>
      appliedByItemId[item.id] !== undefined &&
      !editedItemIds.has(item.id) &&
      !rejectedByUser[item.uuid]?.[item.fieldName],
  )
  if (fullyAccepted.length > 0) {
    parts.push('Accepted fields:')
    for (const item of fullyAccepted) {
      const written = appliedByItemId[item.id]!
      const truncated =
        written.length > 200 ? written.slice(0, 200) + '...' : written
      parts.push(`- ${item.uuid} "${item.fieldName}": ${truncated}`)
    }
  }

  // Manually revised fields: the user replaced the suggested value with their
  // own text in the approval UI. Quote more of the value than for plain
  // acceptances — it's the calibration signal.
  if (editedFields.length > 0) {
    parts.push('Manually revised fields (user replaced the suggestion):')
    for (const e of editedFields) {
      const truncated =
        e.value.length > 500 ? e.value.slice(0, 500) + '...' : e.value
      parts.push(`- ${e.uuid} "${e.fieldName}": ${truncated}`)
    }
  }

  // Partially accepted fields: a hybrid was written, and some chunks were
  // rejected. Surface both so the agent knows the field changed AND which
  // chunks it should target if asked to follow up.
  const partials = completedItems.value
    .map((item) => {
      const entry = rejectedByUser[item.uuid]?.[item.fieldName]
      if (!entry?.partial || appliedByItemId[item.id] === undefined) return null
      return { item, entry }
    })
    .filter(
      (p): p is { item: ApprovalItem; entry: NonNullable<typeof p>['entry'] } =>
        p !== null,
    )
  if (partials.length > 0) {
    parts.push('Partially accepted fields:')
    for (const { item, entry } of partials) {
      const { accepted, total, rejectedSegments } = entry.partial!
      parts.push(
        `- ${item.uuid} "${item.fieldName}": ${accepted}/${total} chunks accepted`,
      )
      parts.push(...rejectedSegments.map(rejectedSegmentLine))
    }
  }

  // Rejected fields: nothing written. One whose chunks were rejected for
  // reasons that differ has them chunk by chunk.
  const fullyRejected = completedItems.value
    .map((item) => {
      const entry = rejectedByUser[item.uuid]?.[item.fieldName]
      if (!entry || appliedByItemId[item.id] !== undefined) {
        return null
      }
      return { item, entry }
    })
    .filter(
      (p): p is { item: ApprovalItem; entry: NonNullable<typeof p>['entry'] } =>
        p !== null,
    )
  if (fullyRejected.length > 0) {
    parts.push('Rejected fields:')
    for (const { item, entry } of fullyRejected) {
      parts.push(...rejectedFieldLines(item.uuid, item.fieldName, entry))
    }
  }

  let agentMessage = parts.join('\n')

  const partialNote = partialRejectionGuidance(rejectedByUser)
  if (partialNote) agentMessage += '\n\n' + partialNote

  const followUp = rejectedWithoutReasonMessage(rejectedByUser)
  if (followUp) agentMessage += '\n' + followUp

  if (editedFields.length > 0) {
    agentMessage +=
      '\n\nThe manually revised fields show what the user wanted instead of your suggestion — treat them as feedback on wording and style and calibrate future suggestions accordingly.'
  }

  agentMessage = appendAgentNote(agentMessage, unchangedNote()) ?? agentMessage

  // Not while the user rejected a text: the translation isn't settled yet.
  if (!Object.keys(rejectedByUser).length) {
    agentMessage = appendAgentNote(agentMessage, outdatedNote()) ?? agentMessage
  }

  const _details: FieldDiffDetailItem[] = completedItems.value
    .filter((item) => appliedByItemId[item.id] !== undefined)
    .map((item) => {
      const fs = findFieldState(item.uuid, item.fieldName)
      // Operations are only meaningful when the entire field was accepted —
      // a partial acceptance reassembles from `splitIntoSegments` rather than
      // the original patch operations, and retries swap the base value out
      // from under each operation.
      const isPartial = !!rejectedByUser[item.uuid]?.[item.fieldName]?.partial
      const hadRetries = fs ? fs.allOperations.length > 0 : false
      const operations =
        fs?.mode === 'patch' && !hadRetries && !isPartial
          ? [...fs.operations]
          : []
      return {
        fieldLabel: item.fieldLabel,
        before: fs?.originalBaseValue || beforeValues.get(item.id) || '',
        after: appliedByItemId[item.id]!,
        mode: (fs?.mode || 'full') as 'full' | 'patch',
        operations,
        plain:
          props.params.fields.find(
            (f) => f.uuid === item.uuid && f.fieldName === item.fieldName,
          )?.fieldType === 'plain',
      }
    })

  const anyRejection = Object.keys(rejectedByUser).length > 0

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
    agentMessage,
    historyIndex: state.currentMutationIndex.value,
    _details,
    // Let the agent respond if anything was rejected, skipped, left without
    // a new text or manually revised, so it can retry and calibrate.
    _skipLlmResponse:
      !anyRejection &&
      !skippedNote &&
      !cutOffCount.value &&
      !failedCount.value &&
      editedFields.length === 0,
  })
}

onMounted(async () => {
  const { cancelled } = await start()
  if (cancelled) {
    emitDone({
      acceptedCount: 0,
      rejectedByUser: {},
      label: $t('aiAgentDelegateRewriteCancelled', 'Rewriting cancelled'),
      agentMessage: 'Rewriting was cancelled by the user.',
    })
  }
})

onBeforeUnmount(() => {
  dispose()
  // During streaming, setValue updated mutatedItemProps — restore to original.
  // During approval, mutatedItemProps is already at original (from
  // transitionToApproval's restoreAll), so we skip to avoid the flash.
  if (phase.value === 'streaming') {
    restoreAll()
  }
})
</script>
