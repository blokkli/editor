import { useBlokkli } from '#imports'
import { itemEntityType } from '#blokkli-build/config'
import type { EntityContext } from '#blokkli/types'
import {
  createEditableFieldOverride,
  type EditableFieldOverride,
} from '#blokkli/editor/composables/useEditableFieldOverride'
import {
  computeDiff,
  computeInsertion,
  flattenSegments,
  reassembleValue,
  renderSegmentDiff,
} from '#blokkli/editor/helpers/diff'
import { escapeHtml } from '#blokkli/editor/helpers/string'
import type { BlockPlace } from './shown'
import type { ApprovalItem } from './types'

export type ApprovalOverrides = {
  /**
   * The field's own element, if it has one that is drawn. An element without a
   * box (in a tab that isn't the active one, in a closed dialog) counts as
   * none: nothing can be marked or anchored there.
   */
  fieldElement(itemId: number): HTMLElement | null
  /**
   * The element that stands for the item on the page: the field's own, or what
   * `standInElement` finds. The page scrolls to it and a manual edit is
   * anchored at it.
   */
  anchorElement(itemId: number): HTMLElement | null
  /**
   * For a field without an element of its own, the nearest element that
   * stands for it: the page in the band of a block that its field doesn't
   * show, else the nearest block that is drawn, else the page's root. Null
   * for a field with an element of its own.
   */
  standInElement(itemId: number): HTMLElement | null
  /**
   * The field's own element, with or without a box: what hides it can be
   * asked to show it.
   */
  ownElement(itemId: number): HTMLElement | null
  /** Whether the page shows the field's value. */
  isShown(itemId: number): boolean
  /**
   * Whether the page could show the field's value though it doesn't now: a
   * field in proxy mode shows another block than the one that has it, or its
   * element has no box (a composition's other tab, a closed dialog). Whether
   * it then does is only known once it's asked to.
   */
  canBecomeShown(itemId: number): boolean
  /**
   * What a change of the whole field is a change of: as it was when the
   * approval opened, whatever the page shows since.
   */
  original(itemId: number): { value: string; fieldType: 'plain' | 'markup' }
  /**
   * Take the items' previews back, ahead of a change to what the page renders
   * of their blocks (a field in proxy mode shows another block). Until they
   * are resolved again they have no element and no preview.
   */
  release(itemIds: Iterable<number>): void
  /**
   * Resolve the items' previews for the page as it is now, and apply them as
   * they are decided.
   */
  resolve(itemIds: Iterable<number>): void
  /**
   * Whether the page has another element for the item's field than the one
   * its preview was resolved with: its block was rendered anew, came late, or
   * another place of the field is the one in sight.
   */
  isOutdated(itemId: number): boolean
  /** Apply the live preview for these items, honouring the current decisions. */
  apply(itemIds: Iterable<number>): void
  /** Apply the live preview for every item. */
  applyAll(): void
  /**
   * Reset every field to its original DOM before the consumer mutates, and mark
   * the overrides committed so the unmount restore becomes a no-op.
   */
  commitAll(): void
  /** Make an item's override inert so a manual edit starts on a clean field. */
  beginEdit(itemId: number): void
  /** Re-apply an item's preview after a manual edit session ended. */
  endEdit(itemId: number): void
  /** Undo every live preview. Call from the owner's `onBeforeUnmount`. */
  restoreAll(): void
}

type Entry = {
  override: EditableFieldOverride
  /** The entity that has the field: a block, or the host. */
  uuid: string
  fieldName: string
  host: EntityContext
  /** The field's value when the approval opened. */
  original: { value: string; fieldType: 'plain' | 'markup' }
  /**
   * Whether the field can have a preview at all: not one without a config or
   * of a type that has none (a table), whose override does nothing.
   */
  hasPreview: boolean
  isEditing: boolean
  committed: boolean
  /** Its preview is taken back until it's resolved again. */
  released: boolean
}

function hasBox(
  element: HTMLElement | null | undefined,
): element is HTMLElement {
  return !!element && element.getClientRects().length > 0
}

/**
 * Own the live-preview overrides for a whole approval batch.
 *
 * This deliberately lives above the highlight layer. Whether a field has its
 * own element decides how its preview is applied, whether the page can mark
 * its changes and whether the list says that it isn't shown: all of these
 * answers come from one object.
 *
 * `items` is treated as frozen: every consumer builds its item list before
 * mounting DiffApproval (the sibling `sortedItems` snapshot relies on the same
 * thing). Items appearing later simply have no override and are skipped.
 *
 * An item's preview is resolved for the page as it is: what shows its field,
 * and the elements. When the approval makes the page render a block anew (a
 * field in proxy mode shows another block), the previews in it are taken back
 * first (`release`) and resolved again after (`resolve`).
 */
export function useApprovalOverrides(options: {
  /** The batch, as a stable snapshot. */
  items: ApprovalItem[]
  /**
   * The item as it currently stands — a manual edit replaces its value and
   * drops its segments, and the preview must follow that.
   */
  effectiveItem: (itemId: number) => ApprovalItem | undefined
  /** Acceptance keyed by `ApprovalUnit.key`. */
  selected: Record<string, boolean>
  /** See DiffApproval's prop of the same name. */
  insertionsOnly: () => boolean
  /** Where a block is on the page (`walkPage`). */
  placeOf: (uuid: string) => BlockPlace | undefined
}): ApprovalOverrides {
  // Kept for the overrides that are created after the setup.
  const app = useBlokkli()
  const { blocks, context, directive, dom, types, ui } = app

  /**
   * Strict host resolution: an unknown block yields no host at all, rather than
   * a host with an empty bundle that would silently resolve a different (or no)
   * editable field config.
   */
  function resolveHost(uuid: string): EntityContext | null {
    if (uuid === context.value.entityUuid) {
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

  /** A block's element, if it is drawn. */
  function blockElement(uuid: string): HTMLElement | null {
    // The registered one first: the block that a field in proxy mode shows
    // also has a page in the band, earlier in the document.
    const element =
      dom.registeredBlocks.value[uuid] ??
      document.querySelector<HTMLElement>(
        `[data-bk-uuid="${CSS.escape(uuid)}"]`,
      )
    return hasBox(element) ? element : null
  }

  function providerElement(): HTMLElement | null {
    const element = document.querySelector<HTMLElement>(
      `[data-provider-uuid="${CSS.escape(context.value.entityUuid)}"][data-blokkli-provider-active="true"]`,
    )
    return hasBox(element) ? element : null
  }

  /**
   * The element that stands for the fields of an entity that have none of
   * their own, most specific first:
   *
   * 1. for a block that its field doesn't show, or one inside such a block:
   *    the page that the outermost of them has in the field's band (it's the
   *    block's registered element, and the only place the page has for it);
   * 2. the nearest block around it that is drawn;
   * 3. the provider root, also for the host entity's own fields.
   *
   * Never a block's uuid for the page to find: scrolling to a block without a
   * registered element makes its field show it, and the previews are resolved
   * for the page as it was when the approval opened.
   */
  function standIn(uuid: string): HTMLElement | null {
    const hostUuid = context.value.entityUuid
    if (uuid !== hostUuid) {
      const notShownIn = options.placeOf(uuid)?.notShownIn
      const page = notShownIn ? blockElement(notShownIn) : null
      if (page) {
        return page
      }
      let current: string | undefined = uuid
      while (current && current !== hostUuid) {
        const element = blockElement(current)
        if (element) {
          return element
        }
        current = options.placeOf(current)?.parentUuid
      }
    }
    return providerElement()
  }

  const entries = new Map<number, Entry>()

  for (const item of options.items) {
    const host = resolveHost(item.uuid)
    if (!host) continue
    const override = createEditableFieldOverride(app, item.fieldName, host)
    const config = types.getEditableField(host, item.fieldName)
    entries.set(item.id, {
      override,
      uuid: item.uuid,
      fieldName: item.fieldName,
      host,
      hasPreview: !!config && config.type !== 'table',
      original: {
        value: override.rawOriginalValue,
        fieldType: override.fieldType,
      },
      isEditing: false,
      committed: false,
      released: false,
    })
  }

  function ownElement(itemId: number): HTMLElement | null {
    const entry = entries.get(itemId)
    return entry && !entry.released ? entry.override.element : null
  }

  function fieldElement(itemId: number): HTMLElement | null {
    const element = ownElement(itemId)
    return hasBox(element) ? element : null
  }

  // Nothing stands in for a released item either: what would (its block's
  // page in a band) is about to go.
  function standInElement(itemId: number): HTMLElement | null {
    const entry = entries.get(itemId)
    if (!entry || entry.released || fieldElement(itemId)) {
      return null
    }
    return standIn(entry.uuid)
  }

  /**
   * A field is shown by an element of its own that is drawn, or by a prop of
   * its block's component, if the block is drawn and no field on the way to it
   * shows another block. Nothing is shown in the structure view, where a proxy
   * is every block's element.
   */
  function isShown(itemId: number): boolean {
    const entry = entries.get(itemId)
    if (!entry || entry.released) {
      return false
    }
    if (fieldElement(itemId)) {
      return true
    }
    if (entry.override.shownBy !== 'prop' || ui.isProxyMode.value) {
      return false
    }
    if (entry.uuid === context.value.entityUuid) {
      return !!providerElement()
    }
    if (options.placeOf(entry.uuid)?.notShownIn) {
      return false
    }
    return !!blockElement(entry.uuid)
  }

  function canBecomeShown(itemId: number): boolean {
    const entry = entries.get(itemId)
    if (!entry || ui.isProxyMode.value) {
      return false
    }
    // On its way: the page renders its block anew.
    if (entry.released) {
      return true
    }
    if (options.placeOf(entry.uuid)?.notShownIn) {
      return true
    }
    const element = entry.override.element
    return !!element && element.isConnected && !hasBox(element)
  }

  /** Per-segment acceptance for the item, derived from `selected`. */
  function acceptedBySegmentId(item: ApprovalItem): Record<string, boolean> {
    const out: Record<string, boolean> = {}
    if (!item.segments) return out
    for (const atom of flattenSegments(item.segments)) {
      out[atom.id] = options.selected[`${item.id}:${atom.id}`] !== false
    }
    return out
  }

  /** How much of the item the user currently accepts. */
  function acceptance(item: ApprovalItem): 'all' | 'none' | 'partial' {
    if (item.segments) {
      const atoms = flattenSegments(item.segments).filter((s) => s.changed)
      if (!atoms.length) return 'none'
      const accepted = atoms.filter(
        (atom) => options.selected[`${item.id}:${atom.id}`] !== false,
      ).length
      if (accepted === atoms.length) return 'all'
      return accepted === 0 ? 'none' : 'partial'
    }
    return options.selected[String(item.id)] !== false ? 'all' : 'none'
  }

  function diffHtml(
    item: ApprovalItem,
    override: EditableFieldOverride,
  ): string {
    if (item.segments) {
      return renderSegmentDiff(item.segments, {
        insertionsOnly: options.insertionsOnly(),
        acceptedById: acceptedBySegmentId(item),
      })
    }
    // A plain field's values are text: markup in them is shown, not rendered.
    // Only markup fields are segmented.
    const toDiffed = (value: string) =>
      override.fieldType === 'plain' ? escapeHtml(value) : value
    return options.insertionsOnly()
      ? computeInsertion(toDiffed(item.value))
      : // Diffed against the STORED value: `item.value` is a stored value too,
        // so using the rendered `originalValue` here would paint every bit of
        // markup the backend's filters injected as a user-visible deletion.
        computeDiff(toDiffed(override.rawOriginalValue), toDiffed(item.value))
  }

  /**
   * Apply or remove one item's preview.
   *
   * - With an element: the diff markup renders in place. Segmented items always
   *   re-render, because `renderSegmentDiff` shows rejected chunks as their
   *   original content, so the markup tracks the decisions.
   * - Without an element: diff markup cannot render (the component may escape
   *   the value, e.g. via `v-text`), so the preview is the real value that would
   *   land: the proposed one as it is when all of it is accepted (reassembling
   *   it round-trips through the DOM and is not byte-identical), and the
   *   reassembled one when a part is.
   */
  function applyOne(itemId: number): void {
    const entry = entries.get(itemId)
    if (!entry || entry.isEditing || entry.released) return
    const item = options.effectiveItem(itemId)
    if (!item) return

    const { override } = entry
    const state = acceptance(item)

    if (!override.element) {
      if (state === 'all') {
        override.setValue(item.value)
      } else if (state === 'none') {
        override.restore()
      } else if (item.segments) {
        override.setValue(
          reassembleValue(item.segments, acceptedBySegmentId(item)),
        )
      }
      return
    }

    if (item.segments) {
      override.setDiffHtml(diffHtml(item, override))
      return
    }

    if (state === 'all') {
      override.setDiffHtml(diffHtml(item, override))
    } else {
      override.restore()
    }
  }

  function apply(itemIds: Iterable<number>): void {
    for (const itemId of itemIds) {
      applyOne(itemId)
    }
  }

  function applyAll(): void {
    apply(entries.keys())
  }

  function release(itemIds: Iterable<number>): void {
    for (const itemId of itemIds) {
      const entry = entries.get(itemId)
      if (!entry || entry.released || entry.committed) continue
      entry.override.restore()
      entry.released = true
    }
  }

  function resolve(itemIds: Iterable<number>): void {
    for (const itemId of itemIds) {
      const entry = entries.get(itemId)
      if (!entry || entry.committed || entry.isEditing) continue
      // What the new override puts back is read from the page: the preview
      // of the one before must be gone by then.
      if (!entry.released) {
        entry.override.restore()
      }
      entry.override = createEditableFieldOverride(
        app,
        entry.fieldName,
        entry.host,
      )
      entry.released = false
      applyOne(itemId)
    }
  }

  function isOutdated(itemId: number): boolean {
    const entry = entries.get(itemId)
    if (!entry || entry.released || entry.committed || entry.isEditing) {
      return false
    }
    // Resolved again, it would still do nothing.
    if (!entry.hasPreview) {
      return false
    }
    const element =
      directive.findEditableElement(entry.fieldName, entry.host) ?? null
    return element !== entry.override.element
  }

  return {
    fieldElement,
    standInElement,
    anchorElement: (itemId) => fieldElement(itemId) ?? standInElement(itemId),
    ownElement,
    isShown,
    canBecomeShown,
    original(itemId) {
      // Not known for a block that the page doesn't have: as text, which is
      // shown and never rendered.
      return entries.get(itemId)?.original ?? { value: '', fieldType: 'plain' }
    },
    release,
    resolve,
    isOutdated,
    apply,
    applyAll,
    commitAll() {
      for (const entry of entries.values()) {
        if (!entry.released) {
          entry.override.restore()
        }
        entry.committed = true
      }
    },
    beginEdit(itemId) {
      const entry = entries.get(itemId)
      if (!entry) return
      entry.isEditing = true
      entry.override.restore()
    },
    endEdit(itemId) {
      const entry = entries.get(itemId)
      if (!entry) return
      entry.isEditing = false
      applyOne(itemId)
    },
    restoreAll() {
      for (const entry of entries.values()) {
        if (entry.committed || entry.released) continue
        entry.override.restore()
      }
    },
  }
}
