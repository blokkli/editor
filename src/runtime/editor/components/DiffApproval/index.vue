<template>
  <ApprovalPanel
    :open="!applied"
    :groups="panelGroups"
    :current-key="activeKey"
    :position="currentIndex + 1"
    :total="units.length"
    :apply-label
    :show-reason="!!showReason"
    :editable="!!editable"
    :inert="!!editing"
    @activate="onRowActivated"
    @toggle="toggleUnit"
    @edit="startEdit"
    @reason="setReason"
    @shared-reason="setSharedReason"
    @set-all="setAll"
    @prev="go(-1)"
    @next="go(1)"
    @apply="onApply"
    @cancel="emit('cancel')"
  >
    <template v-if="$slots.notices" #notices>
      <slot name="notices" />
    </template>
  </ApprovalPanel>

  <Highlight
    v-if="!applied"
    ref="highlight"
    :current-key="activeKey"
    :units
    :selected="decisions.selected"
    :overrides
    :editable-keys
    :editing-item-id="editing?.item.id ?? null"
    @activate="onRectActivated"
    @toggle="toggleUnit"
    @edit="startEdit"
  />

  <Teleport v-if="editing" :to="ui.mainLayoutElement.value">
    <EditableOverlay
      :key="`${editing.item.uuid}:${editing.item.fieldName}`"
      :field-name="editing.item.fieldName"
      :host="editing.host"
      :element="editing.element"
      :config="editing.config"
      :value="editing.seed"
      controlled
      @save="onEditSave"
      @close="onEditClose"
    />
  </Teleport>
</template>

<script lang="ts" setup>
import {
  computed,
  nextTick,
  onMounted,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
  useBlokkli,
  onBeforeUnmount,
  watch,
} from '#imports'
import ApprovalPanel from './Panel/index.vue'
import Highlight from './Highlight/index.vue'
import EditableOverlay from '#blokkli/editor/features/editable-field/Overlay/index.vue'
import { onBlokkliEvent, useBlockLabel } from '#blokkli/editor/composables'
import { itemEntityType } from '#blokkli-build/config'
import type { EntityContext } from '#blokkli/types'
import type { EditableFieldConfig } from '#blokkli/editor/features/editable-field/types'
import { flattenSegments, reassembleValue } from '#blokkli/editor/helpers/diff'
import { sanitizeHtml } from '#blokkli/editor/helpers/html'
import { renderCycle } from '#blokkli/editor/helpers/vue'
import type {
  ApprovalGroup,
  ApprovalItem,
  ApprovalUnit,
  DiffApplyPayload,
} from './types'
import { groupsFromUnits, orderItems, unitsFromItems } from './types'
import type { PanelGroup, PanelRow } from './Panel/types'
import { chunkKind, chunkNumber } from './labels'
import {
  createDecisions,
  decide,
  reasonsForApply,
  type DecisionGroup,
} from './reasons'
import {
  changedBlocks,
  pathOf,
  shownWithPath,
  walkPage,
  type ShownOf,
} from './shown'
import { unitDiff } from './unitDiff'
import { useApprovalOverrides } from './useApprovalOverrides'

/**
 * The approval of proposed text changes.
 *
 * A panel over the editor's right edge lists every change, by block, with what
 * is decided about it; the page previews the changes and marks them. The user
 * accepts or rejects each one, gives a reason for a rejection, or revises a
 * proposed text by hand, and applies.
 *
 * Every change is listed, also one that the page doesn't show: a text in a tab
 * that isn't the active one, or of an image that a slider doesn't show. The
 * page shows such a change once it's the current one: the slider shows the
 * image, the tab becomes the active one. Only a change that the page can't
 * show at all is listed as "Not shown on the page".
 */
const props = defineProps<{
  items: ApprovalItem[]
  /**
   * Whether a rejection can have a reason.
   *
   * Used by the agent tools to feed feedback back to the LLM. Leave it off when
   * changes are applied directly with no agent loop.
   */
  showReason?: boolean

  /**
   * Render new values entirely as insertions (<ins>) instead of a diff
   * against the original.
   *
   * For features like translation the new text bears little resemblance to the
   * original, so a word-level diff is just noise. Enabling this shows the new
   * value as a single insertion.
   */
  insertionsOnly?: boolean

  /**
   * Offer an "Edit" action that lets the user manually revise a suggested
   * value in the editable-field overlay before applying. Editing always
   * operates on the whole field; after a manual edit the item's chunk-level
   * units collapse into a single whole-field unit.
   */
  editable?: boolean
}>()

const emit = defineEmits<{
  (e: 'apply', data: DiffApplyPayload): void
  (e: 'cancel'): void
}>()

defineSlots<{
  /**
   * What the user has to know before deciding, above the list: e.g. that not
   * every text that was asked for is offered. The panel covers the sidebars,
   * so nothing said there is seen while a change is approved.
   */
  notices?: () => unknown
}>()

const {
  $t,
  ui,
  eventBus,
  directive,
  context,
  blocks,
  types,
  adapter,
  state,
  dom,
  pager,
} = useBlokkli()

const getBlockLabel = useBlockLabel()

const highlight = useTemplateRef('highlight')

const hostUuid = context.value.entityUuid

function resolveHost(uuid: string): EntityContext | null {
  if (uuid === hostUuid) {
    return {
      type: context.value.entityType,
      bundle: context.value.entityBundle,
      uuid,
    }
  }
  const block = blocks.getBlock(uuid)
  if (!block) return null
  return { type: itemEntityType, bundle: block.bundle, uuid }
}

/** Which of its blocks a field in proxy mode shows, as the page has it. */
const shownOf: ShownOf = (entityUuid, fieldName, uuids) =>
  dom.getRegisteredField(entityUuid, fieldName)?.isPager
    ? (pager.getShown(entityUuid + ':' + fieldName, uuids) ?? undefined)
    : undefined

// The page as it is: walked when the approval opens, and again when the
// approval made a field show another block. Nothing else on the page moves
// while it's open, and the batch is fixed for its lifetime.
const page = shallowRef(walkPage(hostUuid, state.mutatedFields.value, shownOf))

/** Where the field's own element is drawn, if it has one that is. */
function getItemPosition(item: ApprovalItem): { x: number; y: number } | null {
  const host = resolveHost(item.uuid)
  if (!host) return null
  const el = directive.findEditableElement(item.fieldName, host)
  if (!el || !el.getClientRects().length) return null
  return ui.getAbsoluteElementRect(el)
}

// The list's order is the one of the page as the approval found it: a change
// keeps its place when the page shows it later.
const sortedItems = orderItems(props.items, page.value.order, getItemPosition)

// Values the user manually revised, keyed by item id. An edited item collapses
// to a single whole-field unit: its value is replaced and its segments (and
// with them all chunk-level toggles) are dropped.
const editedValues = reactive<Record<number, string>>({})

const effectiveItems = computed<ApprovalItem[]>(() =>
  sortedItems.map((item) =>
    editedValues[item.id] === undefined
      ? item
      : { ...item, value: editedValues[item.id]!, segments: undefined },
  ),
)

const units = computed<ApprovalUnit[]>(() =>
  unitsFromItems(effectiveItems.value),
)

const groups = computed<ApprovalGroup[]>(() => groupsFromUnits(units.value))

function toDecisionGroup(group: ApprovalGroup): DecisionGroup {
  return { uuid: group.uuid, keys: group.units.map((unit) => unit.key) }
}

function groupOf(uuid: string): ApprovalGroup | undefined {
  return groups.value.find((group) => group.uuid === uuid)
}

function unitOf(key: string): ApprovalUnit | undefined {
  return units.value.find((unit) => unit.key === key)
}

// What is decided about each change, and the reasons. Every write goes
// through `decide`, which also settles whether a block has one reason for all
// of its changes.
const decisions = reactive(createDecisions(groups.value.map(toDecisionGroup)))

const overrides = useApprovalOverrides({
  items: sortedItems,
  effectiveItem: (itemId) =>
    effectiveItems.value.find((item) => item.id === itemId),
  selected: decisions.selected,
  insertionsOnly: () => !!props.insertionsOnly,
  placeOf: (uuid) => page.value.places.get(uuid),
})

/** The items whose field the page shows. Read from the page: `renewShown`. */
const shownItemIds = shallowRef(new Set<number>())

/**
 * The items whose field the page shows, or would once their change is the
 * current one. The others have the note "Not shown on the page": a change
 * that is only out of sight until the user goes to it has none.
 */
const showableItemIds = shallowRef(new Set<number>())

/**
 * The items that the page was asked to show and didn't: each was the current
 * change, and stayed out of sight. Nothing else tells that for an element
 * without a box.
 */
const notShowable = new Set<number>()

const currentKey = ref<string | null>(null)

const currentUnit = computed<ApprovalUnit | null>(
  () =>
    units.value.find((unit) => unit.key === currentKey.value) ??
    units.value[0] ??
    null,
)

// A manual edit makes one change of a text's chunks, so a key can go: the
// current change is then the first one.
const activeKey = computed<string | null>(() => currentUnit.value?.key ?? null)

const currentIndex = computed<number>(() =>
  currentUnit.value ? units.value.indexOf(currentUnit.value) : -1,
)

const acceptedCount = computed<number>(
  () =>
    units.value.filter((unit) => decisions.selected[unit.key] !== false).length,
)

const applyLabel = computed(() => {
  return $t('aiAgentBatchRewriteApply', 'Apply @count of @total')
    .replace('@count', acceptedCount.value.toString())
    .replace('@total', units.value.length.toString())
})

// The changes as the list shows them. They change with a manual edit only,
// not with what is decided: a rejected change is listed as it was proposed.
const diffs = computed(() => {
  const byKey: Record<string, { html: string; formattingOnly: boolean }> = {}
  for (const unit of units.value) {
    const original = overrides.original(unit.item.id)
    const diff = unitDiff(unit, {
      original: original.value,
      fieldType: original.fieldType,
      insertionsOnly: !!props.insertionsOnly,
    })
    byKey[unit.key] = {
      // The texts come from a model, a translation service or the stored
      // value: their markup is shown, never run.
      html: sanitizeHtml(diff.html, 'richText'),
      formattingOnly: diff.formattingOnly,
    }
  }
  return byKey
})

const hostLabel = computed<string>(
  () =>
    state.entity.value.bundleLabel ||
    state.entity.value.label ||
    $t('entityTitleTourTitle', 'Page'),
)

function groupLabel(uuid: string): string {
  if (uuid === hostUuid) {
    return hostLabel.value
  }
  const block = blocks.getBlock(uuid)
  if (!block) {
    return $t('aiAgentApprovalGroupUnknown', 'Other changes')
  }
  return getBlockLabel(block.bundle, state.getFieldListItem(uuid)?.props)
}

/** Where a block inside another block is: "Image 2 of 3 in Gallery". */
function groupPlace(uuid: string): string {
  const place = page.value.places.get(uuid)
  if (!place || place.parentUuid === hostUuid) {
    return ''
  }
  const parent = groupLabel(place.parentUuid)
  if (place.count < 2) {
    return $t('aiAgentApprovalPlaceIn', 'In @parent').replace('@parent', parent)
  }
  return $t('aiAgentApprovalPlace', '@block @position of @total in @parent')
    .replace('@block', groupLabel(uuid))
    .replace('@position', place.position.toString())
    .replace('@total', place.count.toString())
    .replace('@parent', parent)
}

/** Which part of its field's text a change is: "Paragraph 2". */
function partLabel(unit: ApprovalUnit): string {
  if (unit.kind !== 'segment') {
    return ''
  }
  const number = chunkNumber(
    flattenSegments(unit.item.segments ?? []),
    unit.segment,
  ).toString()
  switch (chunkKind(unit.segment.tag)) {
    case 'paragraph':
      return $t('aiAgentApprovalChunkParagraph', 'Paragraph @number').replace(
        '@number',
        number,
      )
    case 'listItem':
      return $t('aiAgentApprovalChunkListItem', 'List item @number').replace(
        '@number',
        number,
      )
    case 'heading':
      return $t('aiAgentApprovalChunkHeading', 'Heading @number').replace(
        '@number',
        number,
      )
    case 'quote':
      return $t('aiAgentApprovalChunkQuote', 'Quote @number').replace(
        '@number',
        number,
      )
    case 'list':
      return $t('aiAgentApprovalChunkList', 'List @number').replace(
        '@number',
        number,
      )
    case 'table':
      return $t('aiAgentApprovalChunkTable', 'Table @number').replace(
        '@number',
        number,
      )
    case 'other':
      return `<${unit.segment.tag}> ${number}`
  }
}

/**
 * Resolve the editable field config for an item, or null when the item's field
 * can't be manually edited. Routing is based on the field's *config* type, not
 * the collapsed plain/markup diff type: `plain` uses the textarea input,
 * `frame` the backend-rendered editor (requires `buildEditableFrameUrl`).
 * `markup` and `table` are never editable here.
 */
function editConfigForItem(item: ApprovalItem): EditableFieldConfig | null {
  const host = resolveHost(item.uuid)
  if (!host) return null
  const config = types.getEditableField(host, item.fieldName)
  if (!config) return null
  if (config.type === 'plain') return config
  if (config.type === 'frame') {
    return adapter.buildEditableFrameUrl ? config : null
  }
  return null
}

/**
 * The items whose proposed text can be edited by hand. The overlay needs an
 * element to anchor to, or the action would silently do nothing: the field's
 * own, or what stands in for it. Read from the page: `renewShown`.
 */
const editableItemIds = shallowRef(new Set<number>())

/**
 * Read from the page what it shows of the items. Nothing tells when that
 * changes, so this runs when the approval opens and whenever it made the page
 * show a change.
 */
function renewShown() {
  const shown = new Set(
    sortedItems
      .filter((item) => overrides.isShown(item.id))
      .map((item) => item.id),
  )
  shownItemIds.value = shown
  showableItemIds.value = new Set(
    sortedItems
      .filter(
        (item) =>
          shown.has(item.id) ||
          (!notShowable.has(item.id) && overrides.canBecomeShown(item.id)),
      )
      .map((item) => item.id),
  )
  editableItemIds.value = new Set(
    sortedItems
      .filter(
        (item) =>
          props.editable &&
          !!editConfigForItem(item) &&
          !!overrides.anchorElement(item.id),
      )
      .map((item) => item.id),
  )
}

renewShown()

/** Per-change editability for the page's pills. */
const editableKeys = computed<Record<string, boolean>>(() =>
  Object.fromEntries(
    units.value.map((unit) => [
      unit.key,
      editableItemIds.value.has(unit.item.id),
    ]),
  ),
)

const panelGroups = computed<PanelGroup[]>(() =>
  groups.value.map((group) => {
    const rows: PanelRow[] = group.units.map((unit) => ({
      unitKey: unit.key,
      kind: unit.kind,
      label: unit.item.fieldLabel,
      part: partLabel(unit),
      html: diffs.value[unit.key]?.html ?? '',
      formattingOnly: !!diffs.value[unit.key]?.formattingOnly,
      accepted: decisions.selected[unit.key] !== false,
      reason: decisions.reasons[unit.key] ?? '',
      isShown: shownItemIds.value.has(unit.item.id),
      canBeShown: showableItemIds.value.has(unit.item.id),
      canEdit: editableItemIds.value.has(unit.item.id),
    }))
    return {
      uuid: group.uuid,
      label: groupLabel(group.uuid),
      place: groupPlace(group.uuid),
      notShown: rows.every((row) => !row.canBeShown),
      single: !!decisions.single[group.uuid],
      sharedReason: decisions.shared[group.uuid] ?? '',
      rows,
    }
  }),
)

/**
 * The single entry point for changing what is decided about a block's
 * changes.
 */
function setUnits(group: ApprovalGroup, values: Record<string, boolean>) {
  decide(decisions, toDecisionGroup(group), values)
  const itemIds = new Set<number>()
  for (const unit of group.units) {
    if (unit.key in values) {
      itemIds.add(unit.item.id)
    }
  }
  // Preview first, then measure. The DOM strategy writes synchronously so the
  // measurement below sees it; the props strategy re-renders asynchronously, so
  // it needs the extra pass.
  overrides.apply(itemIds)
  highlight.value?.updateRects()
  nextTick(() => highlight.value?.updateRects())
}

function toggleUnit(key: string) {
  const unit = unitOf(key)
  const group = unit && groupOf(unit.item.uuid)
  if (!group || editing.value || applied.value) return
  setUnits(group, { [key]: decisions.selected[key] === false })
}

function setAll(uuid: string, accepted: boolean) {
  const group = groupOf(uuid)
  if (!group || editing.value || applied.value) return
  setUnits(
    group,
    Object.fromEntries(group.units.map((unit) => [unit.key, accepted])),
  )
}

function setReason(key: string, value: string) {
  decisions.reasons[key] = value
}

function setSharedReason(uuid: string, value: string) {
  decisions.shared[uuid] = value
}

type EditingState = {
  item: ApprovalItem
  host: EntityContext
  element: HTMLElement
  config: EditableFieldConfig
  seed: string
}

/** The active manual-edit session, if any. */
const editing = ref<EditingState | null>(null)

/** The user applied: the panel and the page's marks go, the owner saves. */
const applied = ref(false)

/** Per-segment acceptance for the item, as it is decided. */
function acceptedByIdFor(item: ApprovalItem): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  if (!item.segments) return out
  for (const atom of flattenSegments(item.segments)) {
    out[atom.id] = decisions.selected[`${item.id}:${atom.id}`] !== false
  }
  return out
}

/** Edit the proposed text of the current change's field by hand. */
function startEdit() {
  // Not while the page is about to show a change: the field's element may be
  // on its way out, and its preview is resolved again right after.
  if (editing.value || applied.value || pendingShows) return
  const item = currentUnit.value?.item
  if (!item || !editableItemIds.value.has(item.id)) return
  const config = editConfigForItem(item)
  const host = resolveHost(item.uuid)
  // A field without an element of its own anchors the overlay to what stands
  // in for it: its block, the block's page in a band, or the provider root.
  // The element is purely an anchor here: the overlay is seeded from `value`
  // and the live preview goes through the props-based override.
  const element = overrides.anchorElement(item.id)
  if (!config || !host || !element) return
  // Seed with the value as currently decided: accepted chunks show the
  // proposed text, rejected chunks the original text.
  const seed = item.segments
    ? reassembleValue(item.segments, acceptedByIdFor(item))
    : item.value
  // Restore the field's original DOM synchronously BEFORE the overlay mounts,
  // so the overlay's own override captures a clean field.
  overrides.beginEdit(item.id)
  editing.value = { item, host, element, config, seed }
}

function onEditSave(value: string) {
  const current = editing.value
  if (!current) return
  // No-op edit: keep segments and chunk decisions as they were. This also
  // absorbs pure normalization echoes from the backend editor.
  if (value === current.seed) return
  const item = current.item
  editedValues[item.id] = value
  // The field is now one change, and accepted: a manual revision supersedes
  // whatever was decided about its chunks. The others of its block keep what
  // was decided about them, and a reason they had between them.
  const group = groupOf(item.uuid)
  if (group) {
    decide(decisions, toDecisionGroup(group), { [String(item.id)]: true })
  }
}

async function onEditClose() {
  const current = editing.value
  if (!current) return
  editing.value = null
  // Wait for the (possibly collapsed) item to propagate to the list before
  // re-rendering the diff preview from it.
  await nextTick()
  overrides.endEdit(current.item.id)
  // The field's first change: its chunks may have become one.
  const unit = units.value.find((u) => u.item.id === current.item.id)
  if (unit) {
    setCurrent(unit.key, false)
  }
  highlight.value?.updateRects()
}

function onApply() {
  // Once: the owner keeps the approval mounted while it saves.
  if (applied.value || editing.value) return
  applied.value = true
  // Reset accepted items' editables to their original Vue-tracked DOM BEFORE
  // notifying the consumer (see useApprovalOverrides for the rationale).
  overrides.commitAll()
  emit('apply', {
    selected: { ...decisions.selected },
    reasons: reasonsForApply(decisions, groups.value.map(toDecisionGroup)),
    edited: Object.fromEntries(
      Object.entries(editedValues).map(([id, value]) => [id, value]),
    ),
  })
}

/**
 * Bring a change into view on the page: its own element, or what stands in
 * for its field. Always an element, never a block's uuid: for a block without
 * a registered element, the page would make its field show it.
 */
function scrollToUnit(unit: ApprovalUnit) {
  let target = overrides.anchorElement(unit.item.id)
  if (!target) return
  if (unit.kind === 'segment') {
    // The chunk's element, via the data-chunk-index marker rendered by
    // `renderSegmentDiff`, in the field's own element only. Falls back to the
    // field when the marker isn't there yet (preview still pending).
    const chunk = overrides
      .fieldElement(unit.item.id)
      ?.querySelector<HTMLElement>(
        `[data-chunk-index="${CSS.escape(unit.segment.id)}"]`,
      )
    if (chunk) target = chunk
  }
  eventBus.emit('scrollIntoView', { element: target, immediate: false })
}

let isUnmounted = false

/** The approval is over: nothing is shown, measured or previewed any more. */
function isOver(): boolean {
  return isUnmounted || applied.value
}

/**
 * Resolves once the block has an element that is in the document and isn't
 * `before` (its page in a field's band, or none): the field that didn't show
 * it has rendered it. After a second at the latest, for a block that nothing
 * renders.
 *
 * During the render the block has no element at all for a moment: the page is
 * unregistered before the block is registered.
 */
function whenBlockIsRendered(
  uuid: string,
  before: HTMLElement | undefined,
): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timeout)
      stop()
      resolve()
    }
    const timeout = window.setTimeout(done, 1000)
    // The registration is the only thing that tells: it's reactive, a
    // component's render isn't observable from here.
    const stop = watch(
      () => {
        const element = dom.registeredBlocks.value[uuid]
        return !!element && element !== before && element.isConnected
      },
      (isRendered) => {
        if (isRendered) {
          done()
        }
      },
      { flush: 'post' },
    )
  })
}

/** The element whose being out of sight keeps a change from being seen. */
function revealTarget(item: ApprovalItem): HTMLElement | null {
  // The field's own element. Else its block's: a field that a prop shows, in
  // a block that something hides.
  return (
    overrides.ownElement(item.id) ??
    (item.uuid === hostUuid
      ? null
      : (dom.registeredBlocks.value[item.uuid] ?? null))
  )
}

/**
 * Ask what hides the change's element to show it. Every change is announced,
 * also one that is in sight: what opened for the one before (a composition's
 * dialog) closes again.
 */
function reveal(item: ApprovalItem) {
  eventBus.emit('reveal', { element: revealTarget(item) })
}

/**
 * Make the page show a change that it doesn't, as far as it can: a field in
 * proxy mode shows the change's block, and what hides its element shows it.
 */
async function show(item: ApprovalItem) {
  const places = page.value.places
  if (places.get(item.uuid)?.notShownIn) {
    // The blocks that come into sight and the ones that go out of it are
    // rendered anew: their previews are taken back before, while their
    // elements are still there, and resolved again after.
    const predicted = walkPage(
      hostUuid,
      state.mutatedFields.value,
      shownWithPath(shownOf, pathOf(places, item.uuid)),
    )
    const changed = changedBlocks(places, predicted.places)
    const released = sortedItems
      .filter((other) => changed.has(other.uuid))
      .map((other) => other.id)
    const before = dom.registeredBlocks.value[item.uuid]
    overrides.release(released)
    pager.show(item.uuid)
    await whenBlockIsRendered(item.uuid, before)
    await nextTick()
    // Applied meanwhile: no preview may be written after that.
    if (isOver()) return
    page.value = walkPage(hostUuid, state.mutatedFields.value, shownOf)
    overrides.resolve([
      ...released,
      // A field of a block around the ones that were rendered anew may have
      // had a place inside them.
      ...sortedItems
        .map((other) => other.id)
        .filter((id) => !released.includes(id) && overrides.isOutdated(id)),
    ])
  } else if (overrides.isOutdated(item.id)) {
    // Its block came later than the show that made the page render it.
    overrides.resolve([item.id])
  }

  reveal(item)
  await nextTick()
  if (isOver()) return
  renewShown()
  highlight.value?.updateRects()
  await settle()

  // Asked to, and still out of sight: the page can't show it.
  if (!isOver() && !overrides.isShown(item.id) && !notShowable.has(item.id)) {
    notShowable.add(item.id)
    renewShown()
  }
}

/**
 * Read again what the page shows and where, once it has settled: a band draws
 * its pages a frame after it's measured, and a composition grows around a
 * dialog it opened, or shrinks once it closed, a frame later too.
 */
async function settle() {
  await renderCycle()
  await renderCycle()
  if (isOver()) return
  renewShown()
  highlight.value?.updateRects()
}

/** How many changes wait to be shown, the one being shown included. */
let pendingShows = 0

/** Counts the calls of `goTo`: only the latest one scrolls. */
let latestGo = 0

/** One show at a time: each changes what the next one finds on the page. */
let shows: Promise<void> = Promise.resolve()

/**
 * Bring a change into view: the page shows it if it doesn't, then scrolls to
 * it if asked.
 */
function goTo(unit: ApprovalUnit, scroll: boolean) {
  const go = ++latestGo
  const item = unit.item

  // In sight as it is, and nothing is on its way: in the same tick. So is a
  // change in the Structure view, where nothing can be shown.
  const isInPlace =
    ui.isProxyMode.value ||
    (overrides.isShown(item.id) && !overrides.isOutdated(item.id))
  if (!pendingShows && isInPlace) {
    if (!ui.isProxyMode.value) {
      reveal(item)
      // What was open for the change before may close now.
      void settle()
    }
    if (scroll) {
      scrollToUnit(unit)
    }
    return
  }

  pendingShows++
  shows = shows
    .then(async () => {
      // Another change is the current one by now: it is the one to show.
      if (go !== latestGo || isOver()) return
      await show(item)
      if (go === latestGo && !isOver() && scroll) {
        scrollToUnit(unit)
      }
    })
    .finally(() => {
      pendingShows--
    })
}

/**
 * Make a change the current one. The only way to: the page then shows it, and
 * what was shown for the change before can hide again.
 */
function setCurrent(key: string | null, scroll: boolean) {
  currentKey.value = key
  if (currentUnit.value && !editing.value && !isOver()) {
    goTo(currentUnit.value, scroll)
  }
}

/** A click on a change in the list: it's the current one, shown on the page. */
function onRowActivated(key: string) {
  setCurrent(key, true)
}

/**
 * A click on a change's rectangle on the page: it's the current one. It is in
 * view, so nothing scrolls.
 */
function onRectActivated(key: string) {
  setCurrent(key, false)
}

/** On to the next change (1) or the one before (-1), around the ends. */
function go(step: 1 | -1) {
  const total = units.value.length
  if (!total || editing.value || applied.value) return
  const index = (Math.max(currentIndex.value, 0) + step + total) % total
  setCurrent(units.value[index]?.key ?? null, true)
}

// The keys go from change to change and decide the current one, wherever the
// pointer is. The left and right arrows are the buttons' shortcuts in the
// panel, and so is R, which needs the reason's field.
onBlokkliEvent('keyPressed', (e) => {
  // While a manual edit is open, all keys belong to the overlay.
  if (editing.value || applied.value) return
  if ((e.code === 'Tab' && !e.shift) || e.code === 'ArrowDown') {
    e.originalEvent.preventDefault()
    go(1)
  } else if ((e.code === 'Tab' && e.shift) || e.code === 'ArrowUp') {
    e.originalEvent.preventDefault()
    go(-1)
  } else if (e.code === ' ' || e.code === 'Enter') {
    // The cursor stays where it is, so the same key takes the decision back.
    e.originalEvent.preventDefault()
    if (activeKey.value) {
      toggleUnit(activeKey.value)
    }
  } else if (
    props.editable &&
    e.code.toLowerCase() === 'e' &&
    !e.meta &&
    !e.shift &&
    !e.originalEvent.altKey
  ) {
    e.originalEvent.preventDefault()
    startEdit()
  }
})

onMounted(async () => {
  ui.setIsApproving(true)
  // Previews are applied here rather than during setup so the overrides capture
  // the fields exactly as the consumer left them.
  overrides.applyAll()
  await nextTick()
  highlight.value?.updateRects()
  // The panel lies over the right sidebar's column of the layout, which the
  // layout keeps while a change is approved. If no sidebar was open, the
  // page's viewport got narrower just now, and the editor knows its new size
  // a frame after the layout has it. The first scroll waits for that: one
  // that started before would end behind the panel.
  await renderCycle()
  await renderCycle()
  if (!isUnmounted) {
    setCurrent(activeKey.value, true)
  }
})

onBeforeUnmount(() => {
  isUnmounted = true
  ui.setIsApproving(false)
  // Undo every live preview, re-inserting the original Vue-managed nodes.
  overrides.restoreAll()
  // Nothing is to be shown for a change any more.
  eventBus.emit('reveal', { element: null })
})
</script>
