<template>
  <Teleport v-if="ui.mainLayoutElement.value" :to="ui.mainLayoutElement.value">
    <!-- Over the editor's right edge, from the top: as wide as the right
         sidebar and the strip of its buttons (50px, the last column of the
         main layout's grid in EditProvider.vue), which take no input while a
         change is approved. Over the whole window on a small screen. The
         boundary keeps the wheel from the page, as a sidebar does. -->
    <BlokkliTransition name="approval-panel">
      <ScrollBoundary
        v-if="open"
        ref="root"
        class="bk fixed top-0 right-0 md:w-[calc(var(--bk-sidebar-width-right)+50px)] z-approval-panel pointer-events-auto bg-mono-100 shadow-xl-left size-full"
        data-test="diff-approval-panel"
        :data-test-selected="currentRow?.accepted"
        :data-test-unit-kind="currentRow?.kind"
        :data-test-inert="inert"
        @mousedown="onMouseDown"
        @click.capture="onClick"
      >
        <!-- Dimmed and without input while a text is edited by hand. The
             panel itself stays as it is: it covers the sidebar, and a click on
             it must not reach what is under it. -->
        <div
          class="size-full flex flex-col"
          :class="{ 'opacity-50': inert }"
          :inert
        >
          <!-- Above the list, for the tooltips. A shade lighter than the
               toolbar beside it, to stand apart from it. -->
          <div
            class="relative z-10 shrink-0 h-(--bk-toolbar-height) pl-15 flex items-center bg-mono-800 text-white font-semibold select-none"
          >
            <span class="truncate mr-auto">{{
              $t('aiAgentApprovalTitle', 'Review changes')
            }}</span>

            <button
              type="button"
              class="bk-toolbar-button group/tooltip relative h-full!"
              data-test="diff-approval-prev"
              @click.prevent="$emit('prev')"
            >
              <Icon name="bk_mdi_arrow_back" />
              <Tooltip
                :label="$t('aiAgentApprovalPrevChange', 'Previous change')"
                placement="below-right"
              >
                <template #shortcut>
                  <ShortcutIndicator
                    key-code="ArrowLeft"
                    :label="$t('aiAgentApprovalPrevChange', 'Previous change')"
                    @pressed="$emit('prev')"
                  />
                </template>
              </Tooltip>
            </button>
            <!-- As wide as two numbers of two digits, so that the buttons
                 beside it stay where they are from change to change. -->
            <span
              class="min-w-[7ch] text-center text-sm text-mono-300 whitespace-nowrap tabular-nums"
              data-test="diff-approval-position"
            >
              {{ position }} / {{ total }}
            </span>
            <button
              type="button"
              class="bk-toolbar-button group/tooltip relative h-full!"
              data-test="diff-approval-next"
              @click.prevent="$emit('next')"
            >
              <Icon name="bk_mdi_arrow_forward" />
              <Tooltip
                :label="$t('aiAgentApprovalNextChange', 'Next change')"
                placement="below-right"
              >
                <template #shortcut>
                  <ShortcutIndicator
                    key-code="ArrowRight"
                    :label="$t('aiAgentApprovalNextChange', 'Next change')"
                    @pressed="$emit('next')"
                  />
                </template>
              </Tooltip>
            </button>

            <!-- Its label is in the tooltip: the bar has no room for it. -->
            <button
              type="button"
              class="bk-toolbar-button group/tooltip relative h-full! border-l border-l-mono-600"
              :aria-label="$t('cancel', 'Cancel')"
              data-test="diff-approval-cancel"
              @click.prevent="$emit('cancel')"
            >
              <Icon name="bk_mdi_close" />
              <Tooltip
                :label="$t('cancel', 'Cancel')"
                placement="below-right"
              />
            </button>
          </div>

          <div
            ref="list"
            class="flex-1 min-h-0 overflow-y-auto bk-scrollbar-light p-15 border-l border-l-mono-400"
          >
            <p class="mb-10 text-sm text-mono-700">
              {{
                $t(
                  'aiAgentApprovalHelp',
                  'Accept or reject each change. A click on one shows it on the page.',
                )
              }}
            </p>

            <!-- The keys, with the intro: they scroll away with the list. -->
            <div
              class="mb-15 flex flex-wrap items-center gap-x-15 gap-y-5 text-xs text-mono-700 select-none"
            >
              <span class="flex items-center gap-5">
                <ShortcutIndicator view-only key-code="Tab" />
                <ShortcutIndicator view-only key-code="ArrowUp" />
                <ShortcutIndicator view-only key-code="ArrowDown" />
                <span>{{ $t('aiAgentApprovalKeysNavigate', 'Navigate') }}</span>
              </span>
              <span class="flex items-center gap-5">
                <ShortcutIndicator view-only key-code=" " />
                <span>{{
                  $t('aiAgentApprovalKeysToggle', 'Accept or reject')
                }}</span>
              </span>
              <span v-if="showReason" class="flex items-center gap-5">
                <ShortcutIndicator view-only key-code="r" />
                <span>{{ $t('aiAgentApprovalKeysReason', 'Reason') }}</span>
              </span>
              <span v-if="editable" class="flex items-center gap-5">
                <ShortcutIndicator view-only key-code="e" />
                <span>{{ $t('aiAgentApprovalEdit', 'Edit') }}</span>
              </span>
            </div>

            <!-- What the user has to know before deciding, e.g. that not every
                 text that was asked for is offered. -->
            <div v-if="$slots.notices" data-test="diff-approval-notices">
              <slot name="notices" />
            </div>

            <ApprovalGroup
              v-for="group in groups"
              :key="group.uuid"
              v-bind="group"
              :current-key
              :show-reason
              @activate="$emit('activate', $event)"
              @toggle="onToggle"
              @edit="$emit('edit', $event)"
              @reason="(unitKey, value) => $emit('reason', unitKey, value)"
              @shared-reason="$emit('sharedReason', group.uuid, $event)"
              @set-all="onSetAll(group.uuid, $event)"
              @navigate="onNavigate"
            />
          </div>

          <div
            class="shrink-0 p-15 bg-mono-50 border-t border-t-mono-300 border-l border-l-mono-400"
          >
            <button
              type="button"
              class="bk-button bk-scheme-lime bk-is-fullwidth"
              data-test="diff-approval-apply"
              @click.prevent="$emit('apply')"
            >
              {{ applyLabel }}
            </button>
          </div>
        </div>
      </ScrollBoundary>
    </BlokkliTransition>
  </Teleport>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  useBlokkli,
  useTemplateRef,
  watch,
} from '#imports'
import {
  BlokkliTransition,
  Icon,
  ScrollBoundary,
  ShortcutIndicator,
  Tooltip,
} from '#blokkli/editor/components'
import { onBlokkliEvent } from '#blokkli/editor/composables'
import ApprovalGroup from './Group/index.vue'
import type { PanelGroup, PanelRow } from './types'

/**
 * The approval's list of all changes, by block, with what is decided about
 * each. It shows what the owner hands it and says what the user does; of its
 * own it has what needs its elements: which field has the cursor, and which
 * row is in view.
 */
const props = defineProps<{
  /** Shown. The panel leaves when the user applies. */
  open: boolean
  groups: PanelGroup[]
  /** The key of the change that the page shows. */
  currentKey: string | null
  /** Which change that is, from 1. */
  position: number
  total: number
  applyLabel: string
  /** Whether a rejection can have a reason. */
  showReason: boolean
  /** Whether a proposed text can be edited by hand. */
  editable: boolean
  /**
   * A manual edit is open: the panel is dimmed and takes no input, also none
   * of its keys.
   */
  inert: boolean
}>()

const emit = defineEmits<{
  activate: [unitKey: string]
  toggle: [unitKey: string]
  edit: [unitKey: string]
  reason: [unitKey: string, value: string]
  sharedReason: [uuid: string, value: string]
  setAll: [uuid: string, accepted: boolean]
  prev: []
  next: []
  apply: []
  cancel: []
}>()

const { ui, $t } = useBlokkli()

const root = useTemplateRef<InstanceType<typeof ScrollBoundary>>('root')
const list = useTemplateRef<HTMLDivElement>('list')

function rootElement(): HTMLElement | null {
  const element: unknown = root.value?.$el
  return element instanceof HTMLElement ? element : null
}

function findRow(unitKey: string | null): PanelRow | undefined {
  for (const group of props.groups) {
    const row = group.rows.find((candidate) => candidate.unitKey === unitKey)
    if (row) {
      return row
    }
  }
  return undefined
}

function findGroup(unitKey: string): PanelGroup | undefined {
  return props.groups.find((group) =>
    group.rows.some((row) => row.unitKey === unitKey),
  )
}

const currentRow = computed<PanelRow | undefined>(() =>
  findRow(props.currentKey),
)

/**
 * The field for the reason of a change: its own, or the one for all of its
 * block's changes.
 */
function reasonField(unitKey: string): HTMLTextAreaElement | null {
  const group = findGroup(unitKey)
  if (!group) {
    return null
  }
  const selector = group.single
    ? `[data-approval-group="${CSS.escape(group.uuid)}"] [data-approval-shared] textarea`
    : `[data-approval-row="${CSS.escape(unitKey)}"] textarea`
  return rootElement()?.querySelector<HTMLTextAreaElement>(selector) ?? null
}

/** The reason that the change has: its own, or the one for all. */
function givenReason(unitKey: string): string {
  const group = findGroup(unitKey)
  if (!group) {
    return ''
  }
  return group.single ? group.sharedReason : (findRow(unitKey)?.reason ?? '')
}

/**
 * The cursor goes to the reason of a change, once the owner has decided which
 * fields there are.
 */
async function focusReason(unitKey: string, onlyIfEmpty: boolean) {
  await nextTick()
  if (findRow(unitKey)?.accepted || (onlyIfEmpty && givenReason(unitKey))) {
    return
  }
  reasonField(unitKey)?.focus()
}

/**
 * A rejection by a click, without a reason yet: the next thing to do is to
 * give one.
 */
function onToggle(unitKey: string) {
  const wasAccepted = findRow(unitKey)?.accepted
  emit('toggle', unitKey)
  if (wasAccepted && props.showReason) {
    focusReason(unitKey, true)
  }
}

/** Tab in a reason's field: on to the next change, or the one before. */
function onNavigate(direction: 'prev' | 'next') {
  if (direction === 'next') {
    emit('next')
  } else {
    emit('prev')
  }
}

function onSetAll(uuid: string, accepted: boolean) {
  emit('setAll', uuid, accepted)
  const first = props.groups.find((group) => group.uuid === uuid)?.rows[0]
  if (!accepted && first && props.showReason) {
    focusReason(first.unitKey, true)
  }
}

// R is the way to a change's reason from the keys: it rejects the change if
// need be. The other keys are the owner's, and leave the cursor where it is.
onBlokkliEvent('keyPressed', (e) => {
  const unitKey = props.currentKey
  if (
    !props.open ||
    props.inert ||
    !props.showReason ||
    !unitKey ||
    e.code.toLowerCase() !== 'r' ||
    e.meta ||
    e.shift ||
    e.originalEvent.altKey
  ) {
    return
  }
  // Or the letter is typed into the field.
  e.originalEvent.preventDefault()
  if (findRow(unitKey)?.accepted) {
    emit('toggle', unitKey)
  }
  focusReason(unitKey, false)
})

/**
 * The panel's buttons take no focus: one that a click left focused would take
 * Space and Enter as another click, and they accept and reject the current
 * change.
 */
function onMouseDown(e: MouseEvent) {
  if (e.target instanceof Element && e.target.closest('button')) {
    e.preventDefault()
  }
}

/**
 * A click elsewhere in the panel leaves a reason's field: its keys would go on
 * typing there. (The buttons don't take the focus away themselves.)
 *
 * Before the click does anything (the capture phase): what it does may put the
 * cursor into a reason's field, and renders what was clicked anew.
 */
function onClick(e: MouseEvent) {
  const active = document.activeElement
  const target = e.target
  if (
    !(active instanceof HTMLTextAreaElement) ||
    !(target instanceof Element) ||
    !rootElement()?.contains(active) ||
    target.closest('textarea')
  ) {
    return
  }
  const owner = active.closest('[data-approval-row], [data-approval-shared]')
  if (!owner?.contains(target)) {
    active.blur()
  }
}

/** Bring the row of a change into view, inside the list only. */
function revealRow(unitKey: string | null) {
  const container = list.value
  if (!container || !unitKey) {
    return
  }
  const row = container.querySelector<HTMLElement>(
    `[data-approval-row="${CSS.escape(unitKey)}"]`,
  )
  if (!row) {
    return
  }
  const margin = 10
  const bounds = container.getBoundingClientRect()
  const rect = row.getBoundingClientRect()
  if (rect.top < bounds.top + margin) {
    container.scrollTop -= bounds.top + margin - rect.top
  } else if (rect.bottom > bounds.bottom - margin) {
    container.scrollTop += Math.min(
      rect.bottom - (bounds.bottom - margin),
      rect.top - (bounds.top + margin),
    )
  }
}

// The current change can change from outside the panel (the keys, a click on
// the page): its row follows, once it's rendered as the current one.
watch(() => props.currentKey, revealRow, { flush: 'post' })

onMounted(() => {
  // What had the focus is now behind the panel, e.g. the field of the agent's
  // conversation: it would take the approval's keys, unseen.
  const active = document.activeElement
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    !rootElement()?.contains(active)
  ) {
    active.blur()
  }
})
</script>
